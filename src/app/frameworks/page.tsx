import type { Metadata } from "next";
import { FrameworksView } from "@/components/frameworks/view";

export const metadata: Metadata = { title: "Frameworks · AI Lab" };

export default function Page() {
  return <FrameworksView />;
}
