import type { z } from "zod";
import { problem } from "@/lib/api/problem";

/** Також декорує відповіді auth/rate/failure обгортки, не змінюючи загальний route. */
export const privateDraftLinkResponse = (response: Response) => {
  response.headers.set("cache-control", "private, no-store");
  response.headers.set("x-robots-tag", "noindex, nofollow");
  return response;
};

export const draftLinkUnsupported = (allow: "POST" | "DELETE") =>
  privateDraftLinkResponse(new Response(null, { status: 405, headers: { allow } }));

export const draftLinkOriginAllowed = (request: Request) =>
  request.headers.get("origin") === new URL(request.url).origin &&
  request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() === "application/json";

/** Обмеження потокових байтів до JSON.parse, незалежно від Content-Length. */
export const readDraftLinkBody = async <S extends z.ZodType>(request: Request, schema: S, maxBytes: number) => {
  const reader = request.body?.getReader();
  if (!reader) return { response: problem(400, "Некоректний запит") };
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return { response: problem(413, "Тіло запиту завелике") };
      }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
    const parsed = schema.safeParse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
    return parsed.success ? { data: parsed.data } : { response: problem(400, "Некоректний запит") };
  } catch {
    return { response: problem(400, "Некоректний запит") };
  } finally { reader.releaseLock(); }
};
