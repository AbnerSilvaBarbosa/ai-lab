import type { Metadata } from "next";
import { PromptStudio } from "@/components/prompts/studio";

export const metadata: Metadata = { title: "Prompts · AI Lab" };

export default function Page() {
  return <PromptStudio />;
}
