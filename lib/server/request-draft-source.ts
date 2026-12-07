import { isDraftReplyRef, isDraftSourceProof } from "@/lib/requests/draft-value";
import { readVar } from "./env";
import { sessionSecret } from "./session-secret";

export interface RequestDraftSource { id: string; replyRef: string | null }

const DOMAIN = "request-draft-publication:v1:";
const encoder = new TextEncoder();
const signedMessage = (id: string, replyRef: string) => encoder.encode(`${DOMAIN}${id}.${replyRef}`);
const key = async () => {
  const secret = sessionSecret({ AUTH_SECRET: readVar("AUTH_SECRET"), DEPLOY_ENV: readVar("DEPLOY_ENV") });
  return secret ? crypto.subtle.importKey("raw", new Uint8Array(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]) : null;
};

/** Засвідчує джерело публікації без токена доступу до чернетки. */
export const signDraftSource = async (id: string, replyRef = "") => {
  const signingKey = await key();
  if (!signingKey) return null;
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", signingKey, signedMessage(id, replyRef)));
  const hex = Array.from(signature, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${id}.${replyRef}.${hex}`;
};

/** Перевірка не читає чернетку: збережену копію можна опублікувати після спливу посилання. */
export const verifyDraftSource = async (proof: unknown): Promise<RequestDraftSource | null> => {
  if (!isDraftSourceProof(proof)) return null;
  const [id, replyRef, hex] = proof.split(".");
  if (replyRef && !isDraftReplyRef(replyRef)) return null;
  const signingKey = await key();
  if (!signingKey) return null;
  const signature = Uint8Array.from(hex.match(/../g) ?? [], (byte) => Number.parseInt(byte, 16));
  return await crypto.subtle.verify("HMAC", signingKey, signature, signedMessage(id, replyRef)) ? { id, replyRef: replyRef || null } : null;
};
