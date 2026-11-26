-- Decisões tipadas (tela /decisoes): uma linha por pergunta de cada decisão.
-- Mesmo database e usuário da observabilidade (ai_obs).
CREATE TABLE IF NOT EXISTS ai_obs.decisions
(
    run_id      String,                   -- id da corrida ('avulsa' no modo uma mensagem)
    engine      LowCardinality(String),   -- laya | kev | jev | llm
    model       String,
    item_id     String,                   -- id da mensagem do conjunto (ou 'livre')
    question_id LowCardinality(String),   -- setor | urgencia | quer_sair | sentimento
    pick        String,                   -- resposta do motor
    gold        String,                   -- gabarito ('' quando não há)
    correct     Nullable(UInt8),
    confidence  Float32,                  -- probabilidade da resposta escolhida
    route       LowCardinality(String),   -- auto | review
    ms          UInt32,                   -- tempo da chamada
    error       String,
    created_at  DateTime64(3)
)
ENGINE = MergeTree
ORDER BY (engine, created_at)
TTL toDateTime(created_at) + INTERVAL 90 DAY;
