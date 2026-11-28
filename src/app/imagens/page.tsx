import type { Metadata } from "next";
import { ImagesView } from "@/components/images/view";

export const metadata: Metadata = { title: "Imagens · AI Lab" };

export default function Page() {
  return <ImagesView />;
}
