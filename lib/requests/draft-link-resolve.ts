import { isDraftRecord, isDraftSourceId, isDraftSourceProof, parseDraftValue } from "./draft-value";

export const resolveDraftLink = async (token: string, signal: AbortSignal) => {
  const response = await fetch("/api/request-draft-links/resolve", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ token }), cache: "no-store", signal,
  });
  if (!response.ok) throw new Error("resolve failed");
  const body: unknown = await response.json();
  if (!isDraftRecord(body) || !isDraftSourceId(body.sourceId) ||
    typeof body.expiresAt !== "number" || !Number.isFinite(body.expiresAt) || body.expiresAt <= Date.now()) throw new Error("invalid link");
  const draft = parseDraftValue(body.draft);
  if (!draft || draft.files.length || draft.channelOptIn !== false) throw new Error("invalid draft");
  const sourceProof = isDraftSourceProof(body.sourceProof) ? body.sourceProof : undefined;
  return { draft, sourceId: body.sourceId, ...(sourceProof ? { sourceProof } : {}) };
};
