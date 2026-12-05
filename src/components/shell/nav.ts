import {
  Activity,
  Cursor03,
  FileCode02,
  Home03,
  Image01,
  LayersThree01,
  MessageChatCircle,
  Route,
  Scales02,
  Sliders04,
} from "@untitledui/icons";
import type { FC, SVGProps } from "react";

/*
 * As telas do lab, agrupadas por área (o que cada uma testa). Uma tela nova entra na área dela aqui;
 * a sidebar e o menu do celular leem esta lista.
 */

export type NavItem = { href: string; label: string; desc: string; icon: FC<SVGProps<SVGSVGElement>> };
export type NavArea = { id: string; label?: string; items: NavItem[] };

export const NAV_AREAS: NavArea[] = [
  { id: "inicio", items: [{ href: "/", label: "Início", desc: "Visão geral do laboratório", icon: Home03 }] },
  {
    id: "chat",
    label: "Chat",
    items: [
      { href: "/assistant-ui", label: "assistant-ui", desc: "Chat que gera a interface (componentes dentro da conversa)", icon: MessageChatCircle },
      { href: "/ui-sdk", label: "ui-sdk", desc: "Agente que opera um painel que já existe", icon: Cursor03 },
    ],
  },
  {
    id: "modelos",
    label: "Modelos",
    items: [
      { href: "/parametros", label: "Parâmetros", desc: "Temperatura, top-p e companhia, com as probabilidades reais", icon: Sliders04 },
      { href: "/roteamento", label: "Roteamento", desc: "OpenRouter escolhendo provedor e modelo", icon: Route },
      { href: "/decisoes", label: "Decisões", desc: "Modelos que respondem perguntas tipadas", icon: Scales02 },
      { href: "/imagens", label: "Imagens", desc: "Geração de imagem", icon: Image01 },
    ],
  },
  {
    id: "engenharia",
    label: "Engenharia",
    items: [
      { href: "/prompts", label: "Prompts", desc: "Versões, rótulos e registros de prompt", icon: FileCode02 },
      { href: "/frameworks", label: "Frameworks", desc: "AI SDK × Mastra × LangChain em 10 níveis", icon: LayersThree01 },
    ],
  },
  {
    id: "producao",
    label: "Produção",
    items: [{ href: "/observabilidade", label: "Observabilidade", desc: "Traces, custo e latência", icon: Activity }],
  },
];

/** Item ativo: o de prefixo mais longo que casa com a rota (o "/" só casa com a própria home). */
export function activeHref(pathname: string) {
  const all = NAV_AREAS.flatMap((a) => a.items.map((i) => i.href));
  return all.filter((h) => (h === "/" ? pathname === "/" : pathname === h || pathname.startsWith(`${h}/`))).sort((a, b) => b.length - a.length)[0];
}
