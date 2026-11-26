-- Observabilidade das chamadas de IA (tokens, custo, tempo, passos, ferramentas).
-- Quem grava é a integração de telemetria do AI SDK (src/engines/ai-sdk/telemetry.ts).
-- Fica num database separado: a IA (ai_reader) não lê nem escreve aqui.

CREATE DATABASE IF NOT EXISTS ai_obs;

-- Uma linha por chamada de streamText (um "run"). Um turno do ui-sdk pode ter vários:
-- a ferramenta roda no navegador e o front reenvia o resultado, abrindo outro run.
CREATE TABLE IF NOT EXISTS ai_obs.runs
(
    call_id          String,
    chat_id          String,
    turn             UInt16,                   -- nº da mensagem da pessoa na conversa
    kind             LowCardinality(String),   -- 'user' (pedido) | 'tool-result' (continuação)
    engine           LowCardinality(String),
    scenario         LowCardinality(String),
    provider         LowCardinality(String),
    model            LowCardinality(String),
    started_at       DateTime64(3),
    ended_at         DateTime64(3),
    duration_ms      UInt32,
    ttft_ms          Nullable(UInt32),         -- tempo até o primeiro token do 1º passo
    status           LowCardinality(String),   -- 'ok' | 'error' | 'aborted'
    error            String,
    finish_reason    LowCardinality(String),
    steps            UInt16,
    input_tokens     UInt32,
    output_tokens    UInt32,
    reasoning_tokens UInt32,
    cached_tokens    UInt32,
    total_tokens     UInt32,
    cost_usd         Float64,                  -- custo real informado pelo OpenRouter
    tools            Array(LowCardinality(String)),
    prompt           String,
    output           String
)
ENGINE = MergeTree
ORDER BY (started_at, call_id)
TTL toDateTime(started_at) + INTERVAL 90 DAY;

-- Uma linha por passo (uma chamada ao modelo dentro do run).
CREATE TABLE IF NOT EXISTS ai_obs.steps
(
    call_id          String,
    step             UInt16,
    model            LowCardinality(String),
    started_at       DateTime64(3),
    duration_ms      UInt32,                   -- passo inteiro (modelo + ferramentas do servidor)
    response_ms      UInt32,                   -- só a resposta do modelo
    ttft_ms          Nullable(UInt32),
    output_tps       Nullable(Float32),        -- tokens de saída por segundo
    input_tokens     UInt32,
    output_tokens    UInt32,
    reasoning_tokens UInt32,
    cached_tokens    UInt32,
    cost_usd         Float64,
    finish_reason    LowCardinality(String),
    tool_calls       Array(LowCardinality(String)),
    text             String
)
ENGINE = MergeTree
ORDER BY (call_id, step)
TTL toDateTime(started_at) + INTERVAL 90 DAY;

-- Uma linha por chamada de ferramenta. As do navegador (snapshot/act/query) não rodam
-- no servidor: ficam com status 'client' e sem duração.
CREATE TABLE IF NOT EXISTS ai_obs.tool_calls
(
    call_id      String,
    step         UInt16,
    tool_call_id String,
    tool_name    LowCardinality(String),
    started_at   DateTime64(3),
    duration_ms  Nullable(UInt32),
    status       LowCardinality(String),       -- 'ok' | 'error' | 'client'
    input        String,
    output       String,
    error        String
)
ENGINE = MergeTree
ORDER BY (call_id, step, started_at)
TTL toDateTime(started_at) + INTERVAL 90 DAY;

CREATE USER IF NOT EXISTS ai_obs
    IDENTIFIED WITH sha256_password BY 'ai_obs'
    SETTINGS
        max_execution_time = 20,
        output_format_json_quote_64bit_integers = 0,
        output_format_json_quote_decimals = 0;

GRANT SELECT, INSERT ON ai_obs.* TO ai_obs;
