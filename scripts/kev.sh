#!/bin/sh
# Sobe o Kev (modelo de decisão aberto, compatível com o Jev) em http://127.0.0.1:8009.
# Precisa de uv (https://docs.astral.sh/uv/). Na 1ª vez clona o repositório e baixa ~2 GB de pesos.
# KEV_RUN troca o modelo: jaredpalmer/kev-4b pede um Mac de 32 GB ou uma GPU (veja o README do Kev).
set -e
DIR=.decision-models/kev
[ -d "$DIR" ] || git clone --depth 1 https://github.com/jaredpalmer/kev.git "$DIR"
cd "$DIR"
uv sync --extra serve
exec uv run --extra serve python -m kev.serve --run "${KEV_RUN:-jaredpalmer/kev-0.8b}" --port "${KEV_PORT:-8009}"
