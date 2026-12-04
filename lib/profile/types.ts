// lib/profile/types.ts
//
// Профіль виконавця, спільний для сервера й клієнта. Тексти людина пише
// вільно, а теги розбираємо з них самі (lib/tags): «Про себе» дає
// заявлені навички, кожна робота — підтверджені. Те, що в роботах,
// вагоміше: за запитом «бот для запису» вище той, хто такий бот робив.

export interface ProfileWork {
  id: string;
  title: string;
  /** Що зроблено, для кого, чим: з цього розбираємо теги роботи. */
  description: string;
  url: string;
  /** Картинка роботи: адреса /api/uploads/photos/… або (лише в запиті) data URL нової; порожньо, якщо немає. */
  image: string;
  /** Підсумок: знайдені в тексті й додані вручну, без прихованих. */
  tags: string[];
  /** Додані людиною пошуком чи сірою «+», яких може й не бути в тексті. */
  manualTags: string[];
  /** Знайдені в тексті, але прибрані людиною: з тексту не повертаються. */
  hiddenTags: string[];
}

export interface Profile {
  name: string;
  cityId: string;
  /** Точка на карті, яку людина поставила сама; без неї стоїмо біля центру міста. */
  location: { lat: number; lng: number } | null;
  /** Коротко, ким працює: «UI/UX дизайнер». Показуємо в картці. */
  specialty: string;
  /** «Про себе» вільним текстом. */
  bio: string;
  /** Підсумкові заявлені теги: з «Про себе» й спеціальності та додані вручну, без прихованих. */
  tags: string[];
  /** З них додані вручну (пошуком, сірою «+»). */
  manualTags: string[];
  /** Знайдені в тексті, але прибрані людиною. */
  hiddenTags: string[];
  works: ProfileWork[];
  /** Фото квадратом, JPEG як data URL. */
  photo: string;
  /** Профіль опубліковано: його бачать замовники, а людина відгукується на запити. На карті вона з'являється лише після оплати розміщення. */
  published: boolean;
  updatedAt: string;
}

export const PROFILE_LIMITS = {
  name: 60,
  specialty: 60,
  bio: 800,
  works: 8,
  workTitle: 80,
  workDescription: 500,
  url: 200,
  /** Фото стискаємо в браузері до ~320px, тож понад це — вже не наше. */
  photoBytes: 200_000,
  /** Картинка роботи після стиснення; той самий стеля, що в сервера (PHOTO_MAX_BYTES). */
  workImageBytes: 300_000,
  minTags: 2,
  /** Усього заявлених тегів профілю, з тексту й вручну разом. */
  tags: 30,
  /** З них вручну: інакше можна дописати собі все підряд і вилізти в кожному запиті. */
  manualTags: 15,
  /** Усього тегів однієї роботи. */
  workTags: 15,
  workManualTags: 5,
} as const;

/** Усі теги профілю: спершу заявлені, далі з робіт; без повторів. */
export const profileTags = (profile: Pick<Profile, "tags" | "works">): string[] => [
  ...new Set([...profile.tags, ...profile.works.flatMap((work) => work.tags)]),
];

/** Теги, які підтверджені хоча б однією роботою. */
export const provenTags = (profile: Pick<Profile, "works">): Set<string> => new Set(profile.works.flatMap((work) => work.tags));

/**
 * Чого не вистачає, щоб показатися на карті. Фото й робота не обов'язкові, але
 * профіль з нею вищий за довіру: на це натякаємо, а не вимагаємо.
 */
export const missingForPublish = (profile: Profile): string[] => {
  const missing: string[] = [];
  if (!profile.name.trim()) missing.push("ім'я");
  if (!profile.cityId) missing.push("місто");
  if (!profile.specialty.trim()) missing.push("спеціальність");
  if (profileTags(profile).length < PROFILE_LIMITS.minTags) missing.push(`щонайменше ${PROFILE_LIMITS.minTags} теги`);
  return missing;
};

export const emptyProfile = (name = ""): Profile => ({
  name,
  cityId: "",
  location: null,
  specialty: "",
  bio: "",
  tags: [],
  manualTags: [],
  hiddenTags: [],
  works: [],
  photo: "",
  published: false,
  updatedAt: new Date(0).toISOString(),
});

export const emptyWork = (id: string): ProfileWork => ({ id, title: "", description: "", url: "", image: "", tags: [], manualTags: [], hiddenTags: [] });
