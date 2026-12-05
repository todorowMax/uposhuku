import { problem } from "@/lib/api/problem";
import { draftLinkOriginAllowed, draftLinkUnsupported, privateDraftLinkResponse } from "@/lib/server/request-draft-link-http";
import { draftLinkStorageFailure, revokeRequestDraftLink } from "@/lib/server/request-draft-link-repo";
import { route } from "@/lib/server/route";

const revoke = route<"admin", undefined, { id: string }>({ auth: "admin", rate: "adminDecision" }, async ({ request, params }) => {
  if (!draftLinkOriginAllowed(request)) return problem(403, "Запит відхилено");
  if (!/^rdl_[0-9a-f]{16}$/.test(params.id) || !await revokeRequestDraftLink(params.id).catch(draftLinkStorageFailure)) return problem(404, "Не знайдено");
  return new Response(null, { status: 204 });
});

export const DELETE = async (request: Request, context: { params: Promise<{ id: string }> }) =>
  privateDraftLinkResponse(await revoke(request, context));
const unsupported = () => draftLinkUnsupported("DELETE");
export { unsupported as GET, unsupported as HEAD, unsupported as PUT, unsupported as PATCH, unsupported as POST, unsupported as OPTIONS };
