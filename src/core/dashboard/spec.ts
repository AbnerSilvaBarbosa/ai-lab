// Opções do painel do experimento ui-sdk. Compartilhado por: componentes do painel,
// rota /api/dashboard (monta o SQL) e prompt do agente (sabe o que pode mexer).

export const METRICAS = [
  { value: "receita", label: "Receita", format: "currency" },
  { value: "matriculas", label: "Matrículas", format: "number" },
  { value: "ticket_medio", label: "Ticket médio", format: "currency" },
  { value: "taxa_conclusao", label: "Taxa de conclusão", format: "percent" },
] as const;

export const DIMENSOES = [
  { value: "mes", label: "Mês", temporal: true },
  { value: "semana", label: "Semana", temporal: true },
  { value: "categoria", label: "Categoria", temporal: false },
  { value: "curso", label: "Curso", temporal: false },
  { value: "uf", label: "Estado (UF)", temporal: false },
  { value: "canal", label: "Canal de aquisição", temporal: false },
  { value: "pagamento", label: "Forma de pagamento", temporal: false },
  { value: "cupom", label: "Cupom", temporal: false },
] as const;

export const CATEGORIAS = [
  { value: "todas", label: "Todas" },
  { value: "Programação", label: "Programação" },
  { value: "Dados & IA", label: "Dados & IA" },
  { value: "Design", label: "Design" },
  { value: "Marketing", label: "Marketing" },
  { value: "Negócios", label: "Negócios" },
  { value: "Idiomas", label: "Idiomas" },
] as const;

export const PERIODOS = [
  { value: "30d", label: "30 dias" },
  { value: "90d", label: "90 dias" },
  { value: "12m", label: "12 meses" },
  { value: "tudo", label: "Tudo" },
] as const;

export const GRAFICOS = [
  { value: "line", label: "Linha" },
  { value: "area", label: "Área" },
  { value: "bar", label: "Barras" },
  { value: "pie", label: "Pizza" },
] as const;

export type Metrica = (typeof METRICAS)[number]["value"];
export type Dimensao = (typeof DIMENSOES)[number]["value"];
export type Categoria = (typeof CATEGORIAS)[number]["value"];
export type Periodo = (typeof PERIODOS)[number]["value"];
export type Grafico = (typeof GRAFICOS)[number]["value"];

export type DashboardState = {
  metrica: Metrica;
  dimensao: Dimensao;
  categoria: Categoria;
  periodo: Periodo;
  grafico: Grafico;
  mostrarTabela: boolean;
};

export const DEFAULT_DASHBOARD: DashboardState = {
  metrica: "receita",
  dimensao: "mes",
  categoria: "todas",
  periodo: "12m",
  grafico: "area",
  mostrarTabela: false,
};

/** Rótulos visíveis dos controles: o agente encontra cada um por eles. */
export const CONTROL_LABELS = {
  metrica: "Métrica",
  dimensao: "Agrupar por",
  categoria: "Categoria",
  periodo: "Período",
  grafico: "Tipo de gráfico",
  mostrarTabela: "Mostrar tabela de dados",
} as const;
