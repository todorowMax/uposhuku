import { problem } from "@/lib/api/problem";
import { resolveDraftLinkSchema } from "@/lib/requests/draft-link";
import { draftLinkOriginAllowed, draftLinkUnsupported, privateDraftLinkResponse, readDraftLinkBody } from "@/lib/server/request-draft-link-http";
import { draftLinkStorageFailure, resolveRequestDraftLink } from "@/lib/server/request-draft-link-repo";
import { route } from "@/lib/server/route";

const resolve = route({ auth: "none", rate: "draftLinkResolve" }, async ({ request }) => {
  if (!draftLinkOriginAllowed(request)) return problem(403, "Запит відхилено");
  const body = await readDraftLinkBody(request, resolveDraftLinkSchema, 1024);
  if (body.response) return body.response;
  const result = await resolveRequestDraftLink(body.data.token).catch(draftLinkStorageFailure);
  return result ? Response.json(result) : problem(404, "Не знайдено");
});

export const POST = async (request: Request) => privateDraftLinkResponse(await resolve(request));
const unsupported = () => draftLinkUnsupported("POST");
export { unsupported as GET, unsupported as HEAD, unsupported as PUT, unsupported as PATCH, unsupported as DELETE, unsupported as OPTIONS };
