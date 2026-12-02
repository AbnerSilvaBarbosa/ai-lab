import type { Metadata } from "next";
import { SamplingView } from "@/components/sampling/view";

export const metadata: Metadata = { title: "Parâmetros · AI Lab" };

export default function Page() {
  return <SamplingView />;
}
