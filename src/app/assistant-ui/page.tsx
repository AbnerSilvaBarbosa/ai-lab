import type { Metadata } from "next";
import { AssistantUIChat } from "./chat";

export const metadata: Metadata = { title: "assistant-ui · AI Lab" };

export default function Page() {
  return <AssistantUIChat />;
}
