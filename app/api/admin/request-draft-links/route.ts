import { problem } from "@/lib/api/problem";
import { createDraftLinkSchema } from "@/lib/requests/draft-link";
import { siteUrl } from "@/lib/server/env";
import { draftLinkOriginAllowed, draftLinkUnsupported, privateDraftLinkResponse, readDraftLinkBody } from "@/lib/server/request-draft-link-http";
import { draftLinkStorageFailure, createRequestDraftLink } from "@/lib/server/request-draft-link-repo";
import { route } from "@/lib/server/route";

const create = route({ auth: "admin", rate: "adminDecision" }, async ({ request, user }) => {
  if (!draftLinkOriginAllowed(request)) return problem(403, "Запит відхилено");
  const now = Date.now();
  const body = await readDraftLinkBody(request, createDraftLinkSchema(new Date(now)), 32_768);
  if (body.response) return body.response;
  const result = await createRequestDraftLink({ draft: body.data, adminId: user.id }, now).catch(draftLinkStorageFailure);
  if (!result) return problem(400, "Некоректний запит");
  return Response.json({ id: result.id, url: `${siteUrl()}/draft-request#${result.token}`, expiresAt: result.expiresAt }, { status: 201 });
});

export const POST = async (request: Request) => privateDraftLinkResponse(await create(request));
const unsupported = () => draftLinkUnsupported("POST");
export { unsupported as GET, unsupported as HEAD, unsupported as PUT, unsupported as PATCH, unsupported as DELETE, unsupported as OPTIONS };
