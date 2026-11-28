import { imageEngineStatus } from "@/engines/images";

// Quais geradores estão prontos (servidor local no ar, chave da Cloudflare). Nunca devolve chaves.
export async function GET() {
  return Response.json(await imageEngineStatus());
}
