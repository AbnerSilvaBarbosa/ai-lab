# /// script
# requires-python = ">=3.12,<3.13"
# dependencies = ["mflux==0.24.0"]
# ///
"""
Servidor local de geração de imagem para /imagens (mflux, roda no MLX do Mac).

Carrega o modelo UMA vez e atende em fila (uma imagem por vez: o Mac não ganha nada
gerando duas ao mesmo tempo, só divide a memória).

  GET  /health    -> modelo, quantização, se já carregou e se está ocupado
  POST /generate  -> {prompt, width?, height?, steps?, seed?}
                     devolve {image: "data:image/png;base64,...", ms, seed, steps, width, height, peak_gb}

Variáveis: IMAGEM_MODEL (flux2-klein-4b | z-image-turbo), IMAGEM_QUANTIZE (8), IMAGEM_PORT (8011),
IMAGEM_MODEL_PATH (pasta com o modelo já comprimido; padrão .image-models/<modelo>-<q>bit).

Por que a pasta comprimida: o modelo original tem 16 a 33 GB e só é comprimido DEPOIS de carregar.
Num Mac de 16 GB isso estoura a memória e tudo vai para o swap (Z-Image-Turbo medido num M5 de 16 GB: ~100 s por passo).
`npm run imagem:preparar` faz a compressão uma vez e salva; daí em diante carrega direto os 8 a 10 GB.
"""

import base64
import io
import json
import os
import queue
import random
import sys
import threading
import time
from concurrent.futures import Future
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import mlx.core as mx
from mflux.cli.defaults.defaults import model_inference_steps
from mflux.models.common.config.model_config import AVAILABLE_MODELS

MODEL = os.environ.get("IMAGEM_MODEL", "flux2-klein-4b")
QUANTIZE = int(os.environ.get("IMAGEM_QUANTIZE", "8")) or None
HOST = os.environ.get("IMAGEM_HOST", "127.0.0.1")
PORT = int(os.environ.get("IMAGEM_PORT", "8011"))
DEFAULT_STEPS = model_inference_steps(MODEL)
_default_path = os.path.join(".image-models", f"{MODEL}-{QUANTIZE}bit") if QUANTIZE else ""
MODEL_PATH = os.environ.get("IMAGEM_MODEL_PATH") or (_default_path if _default_path and os.path.isdir(_default_path) else None)
MAX_SIDE = 1536

# O MLX amarra o modelo à thread que o carregou: uma thread só carrega e gera, e os pedidos
# HTTP entram numa fila (que também garante uma imagem por vez).
jobs: "queue.Queue[tuple[dict, Future]]" = queue.Queue()
state = {"model": None, "loading": True, "load_ms": None, "error": None, "busy": False}


def load_model():
    t0 = time.perf_counter()
    try:
        if MODEL == "z-image-turbo":
            from mflux.models.z_image import ZImageTurbo

            model = ZImageTurbo(quantize=None if MODEL_PATH else QUANTIZE, model_path=MODEL_PATH)
        elif MODEL == "flux2-klein-4b":
            from mflux.models.flux2.variants import Flux2Klein

            model = Flux2Klein(
                quantize=None if MODEL_PATH else QUANTIZE, model_path=MODEL_PATH, model_config=AVAILABLE_MODELS["flux2-klein-4b"]
            )
        else:
            raise ValueError(f"IMAGEM_MODEL desconhecido: {MODEL} (use flux2-klein-4b ou z-image-turbo)")
        state["model"] = model
        state["load_ms"] = round((time.perf_counter() - t0) * 1000)
        print(f"[imagem] {MODEL} q{QUANTIZE} carregado em {state['load_ms'] / 1000:.1f}s", flush=True)
    except Exception as exc:  # noqa: BLE001 — o erro vai para /health, a tela mostra
        state["error"] = str(exc)
        print(f"[imagem] falhou ao carregar: {exc}", file=sys.stderr, flush=True)
    finally:
        state["loading"] = False


def snap(v, default):
    """Lados múltiplos de 16 (exigência dos modelos), entre 256 e MAX_SIDE."""
    try:
        v = int(v)
    except (TypeError, ValueError):
        return default
    return max(256, min(MAX_SIDE, v // 16 * 16))


def generate(body):
    prompt = str(body.get("prompt") or "").strip()
    if not prompt:
        raise ValueError("prompt vazio")
    width = snap(body.get("width"), 1024)
    height = snap(body.get("height"), 1024)
    steps = max(1, min(50, int(body.get("steps") or DEFAULT_STEPS)))
    seed = body.get("seed")
    seed = int(seed) if seed not in (None, "") else random.randint(0, 2**31 - 1)

    state["busy"] = True
    try:
        mx.reset_peak_memory()
        t0 = time.perf_counter()
        result = state["model"].generate_image(seed=seed, prompt=prompt, num_inference_steps=steps, width=width, height=height)
        ms = round((time.perf_counter() - t0) * 1000)
        peak_gb = round(mx.get_peak_memory() / 1024**3, 2)
    finally:
        state["busy"] = False

    buf = io.BytesIO()
    result.image.save(buf, format="PNG")
    return {
        "image": "data:image/png;base64," + base64.b64encode(buf.getvalue()).decode(),
        "ms": ms,
        "seed": seed,
        "steps": steps,
        "width": width,
        "height": height,
        "peak_gb": peak_gb,
        "model": MODEL,
        "quantize": QUANTIZE,
    }


def worker():
    load_model()
    while True:
        body, fut = jobs.get()
        try:
            fut.set_result(generate(body))
        except Exception as exc:  # noqa: BLE001 — devolvido ao handler HTTP
            fut.set_exception(exc)


class Handler(BaseHTTPRequestHandler):
    def _json(self, code, payload):
        data = json.dumps(payload).encode()
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path != "/health":
            return self._json(404, {"error": "rota desconhecida"})
        self._json(
            200,
            {
                "ok": state["model"] is not None,
                "model": MODEL,
                "quantize": QUANTIZE,
                "prequantized": bool(MODEL_PATH),
                "default_steps": DEFAULT_STEPS,
                "loading": state["loading"],
                "load_ms": state["load_ms"],
                "busy": state["busy"],
                "error": state["error"],
                "device": f"MLX {mx.__version__} · {mx.default_device()}",
            },
        )

    def do_POST(self):
        if self.path != "/generate":
            return self._json(404, {"error": "rota desconhecida"})
        if state["model"] is None:
            msg = "modelo ainda carregando" if state["loading"] else f"modelo não carregou: {state['error']}"
            return self._json(503, {"error": msg})
        try:
            length = int(self.headers.get("Content-Length") or 0)
            body = json.loads(self.rfile.read(length) or b"{}")
            fut: Future = Future()
            jobs.put((body, fut))
            self._json(200, fut.result())
        except ValueError as exc:
            self._json(400, {"error": str(exc)})
        except Exception as exc:  # noqa: BLE001
            self._json(500, {"error": str(exc)})

    def log_message(self, fmt, *args):
        print(f"[imagem] {self.address_string()} {fmt % args}", flush=True)


if __name__ == "__main__":
    # Sobe o HTTP antes de carregar: a tela já mostra "carregando" em vez de "fora do ar".
    threading.Thread(target=worker, daemon=True).start()
    print(f"[imagem] http://{HOST}:{PORT} · {MODEL} q{QUANTIZE} · {DEFAULT_STEPS} passos", flush=True)
    if not MODEL_PATH and QUANTIZE:
        print("[imagem] aviso: sem cópia comprimida; com 16 GB vai usar swap. Rode antes: npm run imagem:preparar", flush=True)
    ThreadingHTTPServer((HOST, PORT), Handler).serve_forever()
