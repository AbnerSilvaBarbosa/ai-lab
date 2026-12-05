import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { Sidebar } from "@/components/shell/sidebar";
import "./globals.css";

// Untitled UI usa Inter (o theme.css lê a variável --font-inter).
const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "AI Lab",
  description: "Laboratório para testar frameworks de IA: generative UI, agentes e bibliotecas de backend.",
};

// Aplica o tema e a sidebar recolhida antes da pintura (evita piscar): escolha salva ou a do sistema.
const themeScript = `try{var t=localStorage.getItem("ai-lab:theme");var d=t?t==="dark":matchMedia("(prefers-color-scheme: dark)").matches;var h=document.documentElement;h.classList.toggle("dark-mode",d);h.dataset.theme=d?"dark":"light";if(localStorage.getItem("ai-lab:sidebar")==="collapsed")h.dataset.sidebar="collapsed"}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${inter.variable} h-full`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="flex h-full flex-col antialiased">
        <Sidebar />
        <main className="flex min-h-0 flex-1 flex-col transition-[padding] duration-200 ease-(--ease-out) lg:pl-(--sidebar-w)">{children}</main>
      </body>
    </html>
  );
}
