// Geradores de imagem comparados em /imagens (sem código de servidor: a tela usa isto).

export type ImageEngineId = "local" | "cloudflare" | "pollinations";

export type ImageEngineInfo = {
  id: ImageEngineId;
  label: string;
  /** Uma letra para o avatar da coluna. */
  mark: string;
  where: "local" | "nuvem";
  model: string;
  license: string;
  cost: string;
  blurb: string;
  link: string;
};

export const IMAGE_ENGINES: ImageEngineInfo[] = [
  {
    id: "local",
    label: "No seu Mac",
    mark: "M",
    where: "local",
    model: "FLUX.2 klein 4B ou Z-Image-Turbo (8 bits)",
    license: "Apache-2.0",
    cost: "grátis, sem limite",
    blurb: "mflux roda o modelo no MLX da Apple, já comprimido em 8 bits. Carrega uma vez e gera em fila. Nada sai da máquina.",
    link: "https://github.com/filipstrand/mflux",
  },
  {
    id: "cloudflare",
    label: "Cloudflare",
    mark: "C",
    where: "nuvem",
    model: "FLUX.1 [schnell]",
    license: "Apache-2.0",
    cost: "10 mil neurons/dia grátis",
    blurb: "Workers AI. Passou do limite diário, a chamada falha em vez de cobrar (no plano grátis).",
    link: "https://developers.cloudflare.com/workers-ai/platform/pricing/",
  },
  {
    id: "pollinations",
    label: "Pollinations",
    mark: "P",
    where: "nuvem",
    model: "modelo padrão (anônimo)",
    license: "serviço aberto",
    cost: "grátis, sem chave",
    blurb: "Endpoint público sem cadastro: 1 pedido a cada 15 s e marca d'água. Bom para comparar, não para usar sério.",
    link: "https://pollinations.ai",
  },
];

export const isImageEngine = (v: unknown): v is ImageEngineId => IMAGE_ENGINES.some((e) => e.id === v);

export const SIZES = [
  { id: "square", label: "Quadrada", width: 1024, height: 1024 },
  { id: "landscape", label: "Paisagem", width: 1280, height: 720 },
  { id: "portrait", label: "Retrato", width: 720, height: 1280 },
] as const;

export type SizeId = (typeof SIZES)[number]["id"];

/** Ideias prontas no tema da "Escola Online" (a mesma base do resto do lab). */
export const PROMPT_IDEAS = [
  "Capa de curso online de Python: notebook aberto com código colorido, xícara de café, luz da manhã, fotografia realista",
  "Ilustração flat de uma aluna estudando em casa com fones de ouvido, cores vivas, estilo editorial",
  "Banner para e-mail de boas-vindas da Escola Online, o texto \"Bem-vindo!\" em letras grandes, fundo azul com formas geométricas",
  "Professor gravando aula em estúdio pequeno, ring light, câmera no tripé, foto profissional",
];

export type ImageRun = {
  engine: ImageEngineId;
  ok: boolean;
  /** Tempo de ponta a ponta medido no servidor do lab (inclui rede e fila). */
  ms: number;
  /** data URL da imagem. */
  image?: string;
  model?: string;
  width?: number;
  height?: number;
  seed?: number;
  steps?: number;
  /** Só local: tempo da geração em si e pico de memória do MLX. */
  genMs?: number;
  peakGb?: number;
  error?: string;
};

export type ImageEngineStatus = {
  id: ImageEngineId;
  /** Pronto para gerar agora. */
  online: boolean;
  /** Local: servidor no ar, mas o modelo ainda está carregando. */
  loading?: boolean;
  detail: string;
};
