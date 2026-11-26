import type { Metadata } from "next";
import { DecisionsView } from "@/components/decisions/view";

export const metadata: Metadata = { title: "Decisões · AI Lab" };

export default function Page() {
  return <DecisionsView />;
}
