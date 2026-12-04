// lib/telemetry/traffic-source.ts
//
// Звідки прийшла людина: з UTM-мітки або з домену реферера (так їх зберігає
// kit) у канал для звіту. Чиста функція без доступу до бази.

export type TrafficChannel = "threads" | "reddit" | "instagram" | "facebook" | "telegram" | "x" | "tiktok" | "youtube" | "linkedin" | "search" | "direct" | "other";

/** Канали-соцмережі: для окремого блоку звіту. */
export const SOCIAL_CHANNELS: readonly TrafficChannel[] = ["threads", "reddit", "instagram", "facebook", "telegram", "x", "tiktok", "youtube", "linkedin"];

export const CHANNEL_LABELS: Record<TrafficChannel, string> = {
  threads: "Threads",
  reddit: "Reddit",
  instagram: "Instagram",
  facebook: "Facebook",
  telegram: "Telegram",
  x: "X (Twitter)",
  tiktok: "TikTok",
  youtube: "YouTube",
  linkedin: "LinkedIn",
  search: "Пошук",
  direct: "Прямий захід",
  other: "Інші сайти",
};

/** Ключові слова в імені джерела (UTM або домен); перший збіг виграє. */
const RULES: [TrafficChannel, RegExp][] = [
  ["threads", /(^|[^a-z])threads(\.|$|[^a-z])/],
  ["reddit", /(^|[^a-z])(reddit|redd\.it)/],
  ["instagram", /(^|[^a-z])(instagram|ig)(\.|$|[^a-z])/],
  ["facebook", /(^|[^a-z])(facebook|fb|fbclid|l\.facebook|m\.facebook)(\.|$|[^a-z])/],
  ["telegram", /(^|[^a-z])(telegram|t\.me|tg)(\.|$|[^a-z])/],
  ["x", /^(x|twitter|t\.co)(\.|$)|(^|\.)(twitter\.com|x\.com|t\.co)$/],
  ["tiktok", /tiktok/],
  ["youtube", /(youtube|youtu\.be)/],
  ["linkedin", /linkedin|lnkd\.in/],
  ["search", /(^|\.)(google|bing|duckduckgo|yahoo|yandex|ecosia|brave|baidu)(\.|$)|^(google|bing|duckduckgo|yahoo|organic)$/],
];

/** Домени, з яких людина повертається після входу, а не приходить. */
const AUTH_REDIRECTS: ReadonlySet<string> = new Set(["accounts.google.com"]);

const match = (value: string | null | undefined): TrafficChannel | null => {
  const text = value?.trim().toLowerCase();
  if (!text) return null;
  for (const [channel, pattern] of RULES) if (pattern.test(text)) return channel;
  return null;
};

export interface TrafficSource {
  channel: TrafficChannel;
  /** Як показати в таблиці: мітка UTM або домен. */
  label: string;
}

/** UTM сильніша за реферер: посилання з міткою людина могла відкрити в будь-якому застосунку. */
export const classifySource = (utmSource: string | null | undefined, referrer: string | null | undefined): TrafficSource => {
  const utm = utmSource?.trim().toLowerCase() || null;
  if (utm) return { channel: match(utm) ?? "other", label: utm };
  const domain = referrer?.trim().toLowerCase() || null;
  // Повернення зі входу через Google не джерело: людина вже була на сайті.
  if (domain && !AUTH_REDIRECTS.has(domain)) return { channel: match(domain) ?? "other", label: domain };
  return { channel: "direct", label: "—" };
};
