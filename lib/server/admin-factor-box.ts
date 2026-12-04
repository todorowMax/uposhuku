// Окремий ключ для факторів адміністраторів, не пов'язаний з ключем платіжних реквізитів.
import { readVar } from "./env";

const bytes = (value: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(value), c => c.charCodeAt(0));
const base64 = (value: Uint8Array): string => btoa(String.fromCharCode(...value));
const key = async () => {
  const raw = readVar("ADMIN_FACTOR_KEY");
  if (!raw) throw new Error("Ключ шифрування другого фактора не налаштовано");
  const decoded = bytes(raw);
  if (decoded.length !== 32) throw new Error("Невірна довжина ключа другого фактора");
  return crypto.subtle.importKey("raw", decoded, "AES-GCM", false, ["encrypt", "decrypt"]);
};
export const sealFactor = async (value: string, userId: string): Promise<string> => {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const cipher = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(userId) }, await key(), new TextEncoder().encode(value));
  return `1.${base64(iv)}.${base64(new Uint8Array(cipher))}`;
};
export const openFactor = async (value: string, userId: string): Promise<string> => {
  const [version, iv, encrypted] = value.split(".");
  if (version !== "1" || !iv || !encrypted) throw new Error("Невірний формат другого фактора");
  const data = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes(iv), additionalData: new TextEncoder().encode(userId) }, await key(), bytes(encrypted));
  return new TextDecoder().decode(data);
};
