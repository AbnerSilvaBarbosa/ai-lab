import type { Metadata } from "next";
import { RoutingView } from "@/components/routing/view";

export const metadata: Metadata = { title: "Roteamento · AI Lab" };

export default function Page() {
  return <RoutingView />;
}
