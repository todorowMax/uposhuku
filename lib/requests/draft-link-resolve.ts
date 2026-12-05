import { parseDraftValue } from "./draft";

export const resolveDraftLink = async (token: string, signal: AbortSignal) => {
  const response = await fetch("/api/request-draft-links/resolve", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ token }), cache: "no-store", signal,
  });
  if (!response.ok) throw new Error("resolve failed");
  const body: unknown = await response.json();
  const validExpiry = typeof body === "object" && body !== null && "expiresAt" in body &&
    typeof body.expiresAt === "number" && Number.isFinite(body.expiresAt) && body.expiresAt > Date.now();
  const draft = validExpiry && "draft" in body ? parseDraftValue(body.draft) : null;
  if (!draft || draft.files.length || draft.channelOptIn !== false) throw new Error("invalid draft");
  return draft;
};
