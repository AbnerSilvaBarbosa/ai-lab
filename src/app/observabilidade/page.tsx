import type { Metadata } from "next";
import { ObservabilityView } from "@/components/observability/view";

export const metadata: Metadata = { title: "Observabilidade · AI Lab" };

export default function Page() {
  return <ObservabilityView />;
}
