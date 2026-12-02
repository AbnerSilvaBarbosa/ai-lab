import type { Metadata } from "next";
import { ObservabilityView } from "@/components/observability/view";

export const metadata: Metadata = { title: "Observabilidade · AI Lab" };

export default function Page() {
  // O Phoenix serve a interface e o coletor OTLP no mesmo endereço.
  const phoenix = process.env.PHOENIX_COLLECTOR_ENDPOINT?.replace(/\/v1\/traces\/?$/, "").replace(/\/$/, "");
  return <ObservabilityView phoenixUrl={phoenix || undefined} />;
}
