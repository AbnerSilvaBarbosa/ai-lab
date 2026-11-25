-- Usuário que a IA usa. Ele só consegue LER o banco `escola`:
-- mesmo que o modelo gere um DROP/INSERT, o ClickHouse recusa.
CREATE USER IF NOT EXISTS ai_reader
    IDENTIFIED WITH sha256_password BY 'ai_reader'
    SETTINGS
        readonly = 1,                                  -- nada de escrita nem mudança de settings
        max_execution_time = 20,                       -- segundos por consulta
        max_result_rows = 5000,
        result_overflow_mode = 'break',
        output_format_json_quote_64bit_integers = 0,   -- números como número no JSON
        output_format_json_quote_decimals = 0;

GRANT SELECT ON escola.* TO ai_reader;
