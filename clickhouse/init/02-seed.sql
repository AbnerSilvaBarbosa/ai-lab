-- Gera dados sintéticos (mas com padrões realistas) direto no ClickHouse.
-- Padrões "escondidos" para a IA descobrir:
--   * crescimento de alunos ao longo do tempo
--   * picos de vendas na Black Friday (cupom BLACKFRIDAY, 40% off) em 2024 e 2025
--   * cursos de IA lançados depois e crescendo rápido
--   * taxa de conclusão e nota média variam por curso
--   * aulas assistidas concentradas à noite (19h-22h)

-- ---------------------------------------------------------------- cursos
INSERT INTO escola.cursos VALUES
(1,  'Python do Zero',                     'Programação', 'Iniciante',     297, 40,  80,  'Carla Mendes',   '2023-03-01'),
(2,  'JavaScript Moderno',                 'Programação', 'Iniciante',     297, 36,  72,  'Rafael Torres',  '2023-02-01'),
(3,  'React e Next.js na Prática',         'Programação', 'Intermediário', 497, 48,  96,  'Rafael Torres',  '2023-06-01'),
(4,  'Node.js e APIs REST',                'Programação', 'Intermediário', 447, 40,  70,  'Diego Ramos',    '2023-05-01'),
(5,  'TypeScript Avançado',                'Programação', 'Avançado',      397, 24,  48,  'Diego Ramos',    '2024-02-15'),
(6,  'Flutter: Apps Mobile',               'Programação', 'Intermediário', 497, 50,  100, 'Paula Nogueira', '2023-08-01'),
(7,  'Arquitetura de Software',            'Programação', 'Avançado',      697, 32,  60,  'Marcos Vieira',  '2024-04-01'),
(8,  'SQL para Análise de Dados',          'Dados & IA',  'Iniciante',     247, 20,  45,  'Helena Duarte',  '2023-01-15'),
(9,  'Power BI Completo',                  'Dados & IA',  'Iniciante',     347, 30,  64,  'Helena Duarte',  '2023-04-01'),
(10, 'Machine Learning com Python',        'Dados & IA',  'Intermediário', 597, 60,  110, 'Carla Mendes',   '2023-09-01'),
(11, 'Engenharia de Dados com ClickHouse', 'Dados & IA',  'Avançado',      797, 40,  70,  'Otávio Prado',   '2024-09-01'),
(12, 'IA Generativa para Negócios',        'Dados & IA',  'Iniciante',     397, 16,  32,  'Lívia Castro',   '2024-06-01'),
(13, 'Agentes de IA com LLMs',             'Dados & IA',  'Avançado',      897, 30,  56,  'Otávio Prado',   '2025-03-10'),
(14, 'Prompt Engineering',                 'Dados & IA',  'Iniciante',     197, 8,   20,  'Lívia Castro',   '2024-11-01'),
(15, 'UX Design Fundamentos',              'Design',      'Iniciante',     347, 30,  60,  'Renata Lobo',    '2023-02-01'),
(16, 'Figma do Básico ao Avançado',        'Design',      'Intermediário', 397, 28,  64,  'Renata Lobo',    '2023-07-01'),
(17, 'Design de Interfaces Mobile',        'Design',      'Intermediário', 447, 26,  52,  'Igor Sales',     '2024-01-10'),
(18, 'Motion Design',                      'Design',      'Avançado',      547, 34,  68,  'Igor Sales',     '2024-08-01'),
(19, 'Marketing Digital Completo',         'Marketing',   'Iniciante',     297, 40,  85,  'Bruna Freitas',  '2023-01-10'),
(20, 'Tráfego Pago: Google e Meta Ads',    'Marketing',   'Intermediário', 497, 32,  66,  'Caio Monteiro',  '2023-05-15'),
(21, 'SEO na Prática',                     'Marketing',   'Intermediário', 347, 20,  42,  'Bruna Freitas',  '2023-10-01'),
(22, 'Copywriting que Vende',              'Marketing',   'Iniciante',     247, 14,  30,  'Caio Monteiro',  '2024-03-01'),
(23, 'Gestão de Projetos Ágeis',           'Negócios',    'Intermediário', 397, 24,  50,  'Fábio Rezende',  '2023-03-20'),
(24, 'Finanças para Empreendedores',       'Negócios',    'Iniciante',     297, 18,  40,  'Sônia Batista',  '2023-06-15'),
(25, 'Liderança e Gestão de Pessoas',      'Negócios',    'Intermediário', 447, 22,  44,  'Fábio Rezende',  '2024-05-01'),
(26, 'Excel Avançado',                     'Negócios',    'Intermediário', 197, 20,  50,  'Sônia Batista',  '2023-01-05'),
(27, 'Inglês para Tecnologia',             'Idiomas',     'Iniciante',     397, 60,  120, 'Laura Kim',      '2023-04-10'),
(28, 'Inglês Conversação',                 'Idiomas',     'Intermediário', 497, 70,  140, 'Laura Kim',      '2023-09-15'),
(29, 'Espanhol Essencial',                 'Idiomas',     'Iniciante',     347, 50,  100, 'Andrés Molina',  '2024-02-01'),
(30, 'Inglês para Entrevistas',            'Idiomas',     'Avançado',      297, 16,  32,  'Laura Kim',      '2025-08-01');

-- ---------------------------------------------------------------- alunos (60 mil)
INSERT INTO escola.alunos
WITH
    ['Ana','João','Maria','Pedro','Juliana','Lucas','Fernanda','Gabriel','Camila','Rafael',
     'Beatriz','Mateus','Larissa','Gustavo','Amanda','Felipe','Letícia','Bruno','Mariana','Thiago',
     'Carolina','Diego','Isabela','Vinícius','Patrícia','Rodrigo','Aline','Eduardo','Bianca','Leonardo'] AS nomes,
    ['Silva','Santos','Oliveira','Souza','Rodrigues','Ferreira','Alves','Pereira','Lima','Gomes',
     'Costa','Ribeiro','Martins','Carvalho','Almeida','Lopes','Soares','Fernandes','Vieira','Barbosa'] AS sobrenomes,
    arrayFlatten(arrayMap((u, w) -> arrayWithConstant(w, u),
        ['SP','RJ','MG','BA','PR','RS','PE','CE','PA','SC','GO','DF','ES','AM','MA','PB','RN','MT','MS','AL','PI','SE','RO','TO','AC','AP','RR'],
        [22,  9,   10,  6,   6,   5,   4,   4,   3,   4,   3,   3,   2,   2,   2,   2,   2,   2,   1,   1,   1,   1,   1,   1,   1,   1,   1])) AS ufs,
    arrayFlatten(arrayMap((c, w) -> arrayWithConstant(w, c),
        ['Orgânico','Google Ads','Instagram','Indicação','YouTube','TikTok','E-mail'],
        [25,        20,          18,         12,         10,       9,       6])) AS canais,
    toDateTime('2024-01-01 00:00:00') AS inicio,
    dateDiff('second', inicio, now()) AS janela
SELECT
    toUInt32(number + 1) AS aluno_id,
    concat(nomes[1 + cityHash64(number, 1) % length(nomes)], ' ',
           sobrenomes[1 + cityHash64(number, 2) % length(sobrenomes)]) AS nome,
    ufs[1 + cityHash64(number, 3) % length(ufs)] AS uf,
    toUInt8(18 + floor(pow((cityHash64(number, 4) % 10000) / 10000, 1.7) * 47)) AS idade,
    canais[1 + cityHash64(number, 5) % length(canais)] AS canal_aquisicao,
    -- sqrt() concentra cadastros nos meses mais recentes => curva de crescimento
    inicio + toIntervalSecond(toUInt32(janela * sqrt((cityHash64(number, 6) % 1000000) / 1000000))) AS criado_em
FROM numbers(60000);

-- ---------------------------------------------------------------- matrículas
INSERT INTO escola.matriculas
SELECT matricula_id, aluno_id, curso_id, data_matricula, cupom, desconto_pct,
       valor_pago, metodo_pagamento, parcelas, status, progresso_pct
FROM
(
WITH
    now() AS hoje,
    -- popularidade de cada curso (posição = curso_id)
    arrayFlatten(arrayMap((id, w) -> arrayWithConstant(w, id), range(1, 31),
        [10, 8, 9, 6, 4, 5, 3, 9, 8, 7, 4, 10, 12, 8, 5, 6, 3, 2, 8, 6, 4, 4, 4, 4, 3, 7, 6, 4, 3, 5])) AS cursos_pesados
SELECT
    rowNumberInAllBlocks() + 1                                         AS matricula_id,
    m.aluno_id                                                         AS aluno_id,
    m.curso_id                                                         AS curso_id,
    m.data_matricula                                                   AS data_matricula,
    multiIf(m.origem = 'bf', 'BLACKFRIDAY', m.u_cupom < 0.70, '', m.u_cupom < 0.86, 'BEMVINDO10', 'ALUNO20') AS cupom,
    toUInt8(multiIf(cupom = 'BLACKFRIDAY', 40, cupom = 'BEMVINDO10', 10, cupom = 'ALUNO20', 20, 0)) AS desconto_pct,
    toDecimal64(toFloat64(c.preco) * (100 - desconto_pct) / 100, 2)   AS valor_pago,
    multiIf(m.u_pag < 0.46, 'Pix', m.u_pag < 0.86, 'Cartão de crédito', 'Boleto') AS metodo_pagamento,
    toUInt8(if(metodo_pagamento = 'Cartão de crédito', 1 + m.h_parc % 12, 1)) AS parcelas,
    -- taxa de conclusão própria de cada curso (entre 30% e 75%)
    0.30 + (cityHash64(c.curso_id, 7) % 45) / 100                     AS taxa_conclusao,
    dateDiff('day', m.data_matricula, hoje)                           AS dias,
    multiIf(
        m.u_status < 0.04, 'reembolsado',
        m.u_status < 0.10, 'cancelado',
        dias > c.carga_horaria_h * 1.5 AND m.u_fim < taxa_conclusao, 'concluido',
        'em_andamento')                                               AS status,
    toUInt8(multiIf(
        status = 'concluido', 100,
        status = 'reembolsado', m.u_fim * 15,
        status = 'cancelado', 5 + m.u_fim * 45,
        least(95, (dias / (c.carga_horaria_h * 1.5)) * 100 * (0.3 + m.u_fim * 0.7)))) AS progresso_pct
FROM
(
    -- 1 a 4 compras por aluno ao longo do tempo
    SELECT
        aluno_id,
        cursos_pesados[1 + cityHash64(aluno_id, idx, 11) % length(cursos_pesados)] AS curso_id,
        criado_em + toIntervalSecond(toUInt32(idx * 50 * 86400
            + pow((cityHash64(aluno_id, idx, 12) % 1000) / 1000, 2) * 70 * 86400)) AS data_matricula,
        'normal' AS origem,
        (cityHash64(aluno_id, idx, 13) % 1000) / 1000 AS u_cupom,
        (cityHash64(aluno_id, idx, 14) % 1000) / 1000 AS u_pag,
        (cityHash64(aluno_id, idx, 15) % 1000) / 1000 AS u_status,
        (cityHash64(aluno_id, idx, 16) % 1000) / 1000 AS u_fim,
        cityHash64(aluno_id, idx, 17) AS h_parc
    FROM escola.alunos
    ARRAY JOIN range(multiIf(cityHash64(aluno_id, 10) % 100 < 50, 1,
                             cityHash64(aluno_id, 10) % 100 < 78, 2,
                             cityHash64(aluno_id, 10) % 100 < 92, 3, 4)) AS idx

    UNION ALL

    -- campanhas de Black Friday (semana da BF de 2024 e 2025)
    SELECT
        aluno_id,
        cursos_pesados[1 + cityHash64(aluno_id, bf, 21) % length(cursos_pesados)] AS curso_id,
        toDateTime(bf) + toIntervalSecond(cityHash64(aluno_id, bf, 22) % (7 * 86400)) AS data_matricula,
        'bf' AS origem,
        toFloat64(0) AS u_cupom,
        (cityHash64(aluno_id, bf, 24) % 1000) / 1000 AS u_pag,
        (cityHash64(aluno_id, bf, 25) % 1000) / 1000 AS u_status,
        (cityHash64(aluno_id, bf, 26) % 1000) / 1000 AS u_fim,
        cityHash64(aluno_id, bf, 27) AS h_parc
    FROM escola.alunos
    ARRAY JOIN [toDate('2024-11-25'), toDate('2025-11-24')] AS bf
    WHERE criado_em < toDateTime(bf) AND cityHash64(aluno_id, bf, 20) % 100 < 14
) AS m
INNER JOIN escola.cursos AS c ON c.curso_id = m.curso_id
WHERE m.data_matricula <= hoje
  AND toDate(m.data_matricula) >= c.lancado_em
);

-- ---------------------------------------------------------------- avaliações
INSERT INTO escola.avaliacoes
SELECT
    m.matricula_id,
    m.aluno_id,
    m.curso_id,
    -- cada curso tem uma "qualidade" base entre 3.6 e 4.8
    toUInt8(greatest(1, least(5, round(
        3.6 + (cityHash64(m.curso_id, 31) % 13) / 10
        + ((cityHash64(m.matricula_id, 32) % 1000) / 1000
         + (cityHash64(m.matricula_id, 33) % 1000) / 1000
         + (cityHash64(m.matricula_id, 34) % 1000) / 1000 - 1.5) * 1.6)))) AS nota,
    least(now(), m.data_matricula + toIntervalDay(10 + cityHash64(m.matricula_id, 35) % 150)) AS avaliado_em
FROM escola.matriculas AS m
WHERE (m.status = 'concluido' AND cityHash64(m.matricula_id, 30) % 100 < 38)
   OR (m.status = 'em_andamento' AND m.progresso_pct > 50 AND cityHash64(m.matricula_id, 30) % 100 < 10)
   OR (m.status = 'reembolsado' AND cityHash64(m.matricula_id, 30) % 100 < 50);

-- ---------------------------------------------------------------- eventos de aula (milhões)
INSERT INTO escola.eventos_aula
WITH
    now() AS hoje,
    -- distribuição das horas do dia (pico à noite)
    arrayFlatten(arrayMap((h, w) -> arrayWithConstant(w, h), range(24),
        [1, 0, 0, 0, 0, 1, 3, 6, 7, 5, 4, 4, 6, 6, 4, 4, 4, 5, 7, 10, 13, 14, 11, 5])) AS horas,
    arrayFlatten(arrayMap((d, w) -> arrayWithConstant(w, d),
        ['Desktop', 'Mobile', 'Tablet', 'TV'], [45, 40, 9, 6])) AS dispositivos
SELECT
    toStartOfDay(m.data_matricula)
        + toIntervalDay(toUInt32(aula_idx * greatest(1, least(toFloat64(dateDiff('day', m.data_matricula, hoje)), c.carga_horaria_h * 1.5)) / greatest(1, c.total_aulas)))
        + toIntervalHour(horas[1 + cityHash64(m.matricula_id, aula_idx, 41) % length(horas)])
        + toIntervalMinute(cityHash64(m.matricula_id, aula_idx, 42) % 60) AS event_time,
    m.matricula_id,
    m.aluno_id,
    m.curso_id,
    toUInt16(aula_idx + 1) AS aula_numero,
    toUInt16(4 + cityHash64(m.matricula_id, aula_idx, 43) % 38) AS minutos_assistidos,
    dispositivos[1 + cityHash64(m.matricula_id, aula_idx, 44) % length(dispositivos)] AS dispositivo
FROM escola.matriculas AS m
INNER JOIN escola.cursos AS c ON c.curso_id = m.curso_id
ARRAY JOIN range(toUInt32(round(m.progresso_pct / 100 * c.total_aulas))) AS aula_idx
WHERE event_time <= hoje
SETTINGS max_partitions_per_insert_block = 1000;
