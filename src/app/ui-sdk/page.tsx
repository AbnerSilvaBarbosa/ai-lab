import type { Metadata } from "next";
import { UiSdkExperiment } from "./experiment";

export const metadata: Metadata = { title: "ui-sdk · AI Lab" };

export default function Page() {
  return <UiSdkExperiment />;
}
