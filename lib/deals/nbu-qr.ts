// lib/deals/nbu-qr.ts
//
// Посилання для QR-коду платежу за форматом НБУ (версія 002). Уся логіка формату тут, щоб його можна було
// поправити в одному місці. Формат: постанова НБУ № 97 від 19.08.2025, додаток 3. Сканування в банківських
// застосунках НЕ перевірено.
// Тому поруч із кодом завжди є копіювання реквізитів: QR не єдиний шлях.

export interface NbuQrInput {
  recipient: string;
  iban: string;
  taxCode: string;
  /** Сума в гривнях. */
  amount: number;
  purpose: string;
}

// Показ коду керує прапорець `nbu_qr` (lib/features/flags.ts): його вмикають, коли сканування перевірено в банках.

export const NBU_QR_BASE = "https://bank.gov.ua/qr/";
const MAX_ENCODED_BYTES = 475;

// НБУ дозволяє символи Windows-1251 від 0x20 до 0xff, крім 0x7f, 0x98 і 0xa0,
// або їхні еквіваленти в UTF-8. Перевіряємо символи, а не байти UTF-8.
const allowedChars = new Set(new TextDecoder("windows-1251").decode(
  Uint8Array.from(Array.from({ length: 224 }, (_, index) => index + 0x20).filter((byte) => ![0x7f, 0x98, 0xa0].includes(byte))),
));

/** Рядки в рамках одного поля не можуть містити переводів рядка: вони розділяють поля. */
const oneLine = (value: string) => value.replace(/[\r\n]+/g, " ").trim();

/** Суми з двома знаками після крапки: UAH1500.00. */
export const formatQrAmount = (amount: number): string => `UAH${amount.toFixed(2)}`;

/** Рядки за порядком: BCD, 002, UTF-8, UCT, BIC, одержувач, IBAN, сума, код, ціль, reference, призначення, дисплей. */
export const nbuQrLines = (input: NbuQrInput): string[] => [
  "BCD",
  "002",
  "1",
  "UCT",
  "",
  oneLine(input.recipient),
  input.iban.replace(/\s/g, "").toUpperCase(),
  formatQrAmount(input.amount),
  input.taxCode.replace(/\s/g, ""),
  "",
  "",
  oneLine(input.purpose),
  "",
];

/** base64url (без `=`) від UTF-8 байтів. Працює в браузері, Node і Workers. */
const toBase64Url = (text: string): string => {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

/** Те, що кодується в QR: посилання НБУ з упакованими рядками. */
export const nbuQrLink = (input: NbuQrInput): string | null => {
  const lines = nbuQrLines(input);
  if (lines.some((line) => Array.from(line).some((char) => !allowedChars.has(char)))) return null;
  const encoded = toBase64Url(`${lines.join("\n")}\n`);
  return encoded.length <= MAX_ENCODED_BYTES ? `${NBU_QR_BASE}${encoded}` : null;
};
