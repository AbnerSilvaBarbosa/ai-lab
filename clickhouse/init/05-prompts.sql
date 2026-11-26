-- Registro de prompts (versionamento). Mesmo database e usuário da observabilidade,
-- para ligar cada execução à versão de prompt que a gerou.

-- Versões são IMUTÁVEIS: editar = criar a próxima versão. Nada de UPDATE.
CREATE TABLE IF NOT EXISTS ai_obs.prompt_versions
(
    prompt_id  LowCardinality(String),   -- id do cenário: 'analyst' | 'ui-driver'
    version    UInt32,
    template   String,                   -- texto com variáveis {{hoje}}, {{banco}}, {{controles}}
    note       String,                   -- "mensagem de commit": o que mudou e por quê
    created_at DateTime64(3)
)
ENGINE = MergeTree
ORDER BY (prompt_id, version);

-- Rótulos apontam para uma versão ('production'). Mover o rótulo = publicar ou fazer rollback.
-- Cada mudança é uma linha nova; vale a mais recente (argMax por updated_at).
CREATE TABLE IF NOT EXISTS ai_obs.prompt_labels
(
    prompt_id  LowCardinality(String),
    label      LowCardinality(String),
    version    UInt32,
    updated_at DateTime64(3)
)
ENGINE = MergeTree
ORDER BY (prompt_id, label, updated_at);

-- Cada execução guarda a versão do prompt e de onde veio (chat ou sandbox).
-- prompt_version 0 = rascunho (texto ainda não salvo, testado no sandbox).
ALTER TABLE ai_obs.runs ADD COLUMN IF NOT EXISTS prompt_version Nullable(UInt32) AFTER scenario;
ALTER TABLE ai_obs.runs ADD COLUMN IF NOT EXISTS source LowCardinality(String) DEFAULT 'chat' AFTER prompt_version;

-- Em qual registro a versão mora (clickhouse, langfuse, promptlayer, braintrust):
-- a "v2" do Langfuse não é a mesma "v2" do ClickHouse.
ALTER TABLE ai_obs.runs ADD COLUMN IF NOT EXISTS prompt_store LowCardinality(String) DEFAULT 'clickhouse' AFTER prompt_version;
