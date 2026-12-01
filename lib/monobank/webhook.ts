// lib/monobank/webhook.ts
//
// Перевірка підпису вебхука Monobank: ECDSA P-256 / SHA-256 над сирим тілом
// запиту, підпис у DER (заголовок X-Sign), ключ із /api/merchant/pubkey у base64
// від PEM. Web Crypto замість node:crypto: воркер не має зайвих залежностей.
// Основа з Укошика (lib/monobank/webhook.ts).

import { getMonobankToken, terminalToken, TERMINALS, type Terminal } from "./client";

const PUBKEY_URL = "https://api.monobank.ua/api/merchant/pubkey";

const base64ToBytes = (base64: string): Uint8Array => {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
};

const pemToDer = (pem: string): Uint8Array => base64ToBytes(pem.replace(/-----(BEGIN|END) PUBLIC KEY-----/g, "").replace(/\s+/g, ""));

/** Читач ASN.1 DER: байти й довжини з позицією. Окремо від розбору, щоб розбір лишився простим. */
const derReader = (der: Uint8Array) => {
  let offset = 0;
  const byte = (): number => {
    const value = der[offset];
    offset += 1;
    return value;
  };
  const length = (): number => {
    const first = byte();
    if ((first & 0x80) === 0) return first;
    let result = 0;
    for (let index = 0; index < (first & 0x7f); index += 1) result = (result << 8) | byte();
    return result;
  };
  const integer = (): Uint8Array => {
    if (byte() !== 0x02) throw new Error("Очікувався ASN.1 INTEGER");
    const size = length();
    let bytes = der.slice(offset, offset + size);
    offset += size;
    while (bytes.length > 1 && bytes[0] === 0x00) bytes = bytes.slice(1);
    return bytes;
  };
  return { byte, length, integer };
};

const toFixed32 = (bytes: Uint8Array): Uint8Array => {
  if (bytes.length > 32) throw new Error("Ціле число завелике для P-256");
  const out = new Uint8Array(32);
  out.set(bytes, 32 - bytes.length);
  return out;
};

/**
 * DER ECDSA-Sig-Value (SEQUENCE { r INTEGER, s INTEGER }) у сирі 64 байти r||s:
 * саме такий підпис приймає Web Crypto. P-256, тож r і s по 32 байти.
 */
export const derSignatureToRaw = (der: Uint8Array): Uint8Array => {
  const reader = derReader(der);
  if (reader.byte() !== 0x30) throw new Error("Очікувався ASN.1 SEQUENCE");
  reader.length();
  const raw = new Uint8Array(64);
  raw.set(toFixed32(reader.integer()), 0);
  raw.set(toFixed32(reader.integer()), 32);
  return raw;
};

/** Експортовано заради тесту: ключ можна зібрати з PEM, згенерованого локально. */
export const importSpkiPem = (pem: string): Promise<CryptoKey> =>
  crypto.subtle.importKey("spki", pemToDer(pem) as BufferSource, { name: "ECDSA", namedCurve: "P-256" }, false, ["verify"]);

const fetchPublicKey = async (terminal: Terminal): Promise<CryptoKey> => {
  const response = await fetch(PUBKEY_URL, { headers: { "X-Token": getMonobankToken(terminal) } });
  if (!response.ok) throw new Error(`Не вдалося отримати публічний ключ Monobank: ${response.status}`);
  const { key } = (await response.json()) as { key: string };
  return importSpkiPem(new TextDecoder().decode(base64ToBytes(key)));
};

/** Експортовано заради тесту: перевірка проти ключа, переданого напряму, без запиту до банку. */
export const verifyWithKey = (rawBody: string, xSignBase64: string, key: CryptoKey): Promise<boolean> =>
  crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, key, derSignatureToRaw(base64ToBytes(xSignBase64)) as BufferSource, new TextEncoder().encode(rawBody));

/** Не частіше перепитуємо ключ, що вже є, коли підпис не сходиться: поганий X-Sign не має ганяти воркер у банк. */
export const KEY_REFRESH_INTERVAL_MS = 5 * 60_000;
/** Банк ключа не віддав: наступна спроба раніше, щоб справжні вебхуки не чекали повного проміжку. */
export const KEY_RETRY_INTERVAL_MS = 60_000;

interface KeyState {
  key: CryptoKey | null;
  /** Коли востаннє питали банк і чи вдалося. */
  askedAt: number | null;
  failed: boolean;
  /** Запит, що вже йде: одночасні вебхуки чекають на нього, а не роблять свій. */
  pending: Promise<CryptoKey | null> | null;
}

/** Ключ живе, доки живе ізоляція воркера, тож і обмеження частоти діє в межах ізоляції. У кожного терміналу свій. */
const keyStates = new Map<Terminal, KeyState>();

const stateOf = (terminal: Terminal): KeyState => {
  const state = keyStates.get(terminal) ?? { key: null, askedAt: null, failed: false, pending: null };
  keyStates.set(terminal, state);
  return state;
};

/** Питає банк. Збій наявного ключа не стирає, а термінал без ключа просто «не підійшов». */
const askKey = async (terminal: Terminal, state: KeyState): Promise<CryptoKey | null> => {
  try {
    state.key = await fetchPublicKey(terminal);
    state.failed = false;
  } catch {
    state.failed = true;
  }
  state.pending = null;
  return state.key;
};

/**
 * Ключ терміналу: з кешу або свіжий з банку (`fresh` чи коли кешу немає), але не частіше за проміжок. Банк радить
 * брати новий ключ, коли перевірка перестає проходити.
 */
const keyOf = (terminal: Terminal, fresh: boolean): Promise<CryptoKey | null> => {
  const state = stateOf(terminal);
  if (state.key && !fresh) return Promise.resolve(state.key);
  if (state.pending) return state.pending;
  const interval = state.failed ? KEY_RETRY_INTERVAL_MS : KEY_REFRESH_INTERVAL_MS;
  const now = Date.now();
  if (state.askedAt !== null && now - state.askedAt < interval) return Promise.resolve(state.key);
  state.askedAt = now;
  state.pending = askKey(terminal, state);
  return state.pending;
};

/** Чи схожий заголовок на DER-підпис: сміття відсіюємо до будь-яких запитів у банк. */
const isSignature = (xSignBase64: string): boolean => {
  try {
    derSignatureToRaw(base64ToBytes(xSignBase64));
    return true;
  } catch {
    return false;
  }
};

const verifyAcross = async (rawBody: string, xSignBase64: string, fresh: boolean): Promise<boolean> => {
  for (const terminal of TERMINALS) {
    if (!terminalToken(terminal)) continue;
    const key = await keyOf(terminal, fresh);
    if (!key) continue;
    try {
      if (await verifyWithKey(rawBody, xSignBase64, key)) return true;
    } catch {
      // Підпис не розібрався: цей термінал не підійшов.
    }
  }
  return false;
};

/**
 * `rawBody` має бути сирим текстом запиту, а не `JSON.stringify(parsed)`:
 * повторна серіалізація змінює порядок ключів чи пробіли й ламає підпис.
 * Вебхук спільний, тож пробуємо ключі всіх терміналів, для яких є токен: підходить хоч один. Спершу кешовані
 * ключі, і лише коли жоден не підійшов, беремо свіжі (банк радить так робити): справжній вебхук одного
 * терміналу не змушує щоразу оновлювати ключ іншого.
 */
export const verifyWebhookSignature = async (rawBody: string, xSignBase64: string): Promise<boolean> =>
  isSignature(xSignBase64) && ((await verifyAcross(rawBody, xSignBase64, false)) || (await verifyAcross(rawBody, xSignBase64, true)));
