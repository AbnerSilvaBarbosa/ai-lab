-- Base fictícia de uma plataforma de cursos online ("Escola Online").
-- Roda uma única vez, quando o volume do ClickHouse está vazio.

CREATE DATABASE IF NOT EXISTS escola;

CREATE TABLE IF NOT EXISTS escola.cursos
(
    curso_id        UInt32,
    nome            String,
    categoria       LowCardinality(String) COMMENT 'Programação, Dados & IA, Design, Marketing, Negócios, Idiomas',
    nivel           LowCardinality(String) COMMENT 'Iniciante, Intermediário, Avançado',
    preco           Decimal(10, 2)          COMMENT 'Preço cheio em BRL',
    carga_horaria_h UInt16,
    total_aulas     UInt16,
    instrutor       String,
    lancado_em      Date
)
ENGINE = MergeTree
ORDER BY curso_id
COMMENT 'Catálogo de cursos';

CREATE TABLE IF NOT EXISTS escola.alunos
(
    aluno_id        UInt32,
    nome            String,
    uf              LowCardinality(String) COMMENT 'Sigla do estado brasileiro',
    idade           UInt8,
    canal_aquisicao LowCardinality(String) COMMENT 'Orgânico, Google Ads, Instagram, Indicação, YouTube, TikTok, E-mail',
    criado_em       DateTime               COMMENT 'Data de cadastro na plataforma'
)
ENGINE = MergeTree
ORDER BY aluno_id
COMMENT 'Alunos cadastrados';

CREATE TABLE IF NOT EXISTS escola.matriculas
(
    matricula_id     UInt64,
    aluno_id         UInt32,
    curso_id         UInt32,
    data_matricula   DateTime,
    cupom            LowCardinality(String) COMMENT 'Vazio quando não usou cupom. BEMVINDO10, ALUNO20, BLACKFRIDAY',
    desconto_pct     UInt8,
    valor_pago       Decimal(10, 2)         COMMENT 'Valor efetivamente pago em BRL (já com desconto)',
    metodo_pagamento LowCardinality(String) COMMENT 'Pix, Cartão de crédito, Boleto',
    parcelas         UInt8,
    status           LowCardinality(String) COMMENT 'em_andamento, concluido, cancelado, reembolsado',
    progresso_pct    UInt8                  COMMENT 'Percentual do curso concluído (0-100)'
)
ENGINE = MergeTree
PARTITION BY toYear(data_matricula)
ORDER BY (data_matricula, curso_id)
COMMENT 'Vendas/matrículas: uma linha por aluno x curso';

CREATE TABLE IF NOT EXISTS escola.avaliacoes
(
    matricula_id UInt64,
    aluno_id     UInt32,
    curso_id     UInt32,
    nota         UInt8    COMMENT '1 a 5',
    avaliado_em  DateTime
)
ENGINE = MergeTree
ORDER BY (curso_id, avaliado_em)
COMMENT 'Avaliações deixadas pelos alunos';

CREATE TABLE IF NOT EXISTS escola.eventos_aula
(
    event_time         DateTime,
    matricula_id       UInt64,
    aluno_id           UInt32,
    curso_id           UInt32,
    aula_numero        UInt16,
    minutos_assistidos UInt16,
    dispositivo        LowCardinality(String) COMMENT 'Desktop, Mobile, Tablet, TV'
)
ENGINE = MergeTree
PARTITION BY toYYYYMM(event_time)
ORDER BY (curso_id, event_time)
COMMENT 'Cada aula assistida por um aluno (milhões de linhas)';
