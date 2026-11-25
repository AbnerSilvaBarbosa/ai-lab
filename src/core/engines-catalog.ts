// Catálogo de engines de backend (sem código de servidor: o seletor do header usa isto).
// Para adicionar um engine: crie src/engines/<id>/index.ts e registre em src/engines/index.ts.
export const ENGINES = [
  { id: "ai-sdk", label: "Vercel AI SDK", ready: true },
  { id: "langchain", label: "LangChain.js (em breve)", ready: false },
  { id: "mastra", label: "Mastra (em breve)", ready: false },
] as const;

export type EngineId = (typeof ENGINES)[number]["id"];
export const DEFAULT_ENGINE: EngineId = "ai-sdk";
