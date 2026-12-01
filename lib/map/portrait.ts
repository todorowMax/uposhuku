// lib/map/portrait.ts
//
// Портрети виконавців для маркерів карти. Малюємо на полотні в браузері фото
// людини, а поки його немає чи воно не прочиталось, нейтральний силует.
// Чужого обличчя на маркері не буває: демо-атлас тут не використовується.

import type { Performer } from "./types";

/** Сторона полотна портрета, пікселі. */
export const PORTRAIT_SIZE = 192;

/** Атлас демо-облич 4×4: лише фон у DOM для людини без фото (lib/map/avatar-style.ts). */
export const AVATAR_ATLAS = "/map/mock-avatars.webp";
export const AVATAR_COUNT = 16;

/** Номер силуету. Власні фото отримують номери після нього, див. portraitFor. */
export const NO_PORTRAIT = 0;

const photos = new Map<number, HTMLImageElement>();
const indexByUrl = new Map<string, Promise<number>>();
let nextIndex = NO_PORTRAIT + 1;

const decodePhoto = async (url: string) => {
  const image = new Image();
  image.src = url;
  await image.decode();
  const index = nextIndex++;
  photos.set(index, image);
  return index;
};

/**
 * Фото → номер портрета. Адреси стабільні (UUID у ключі), тож кожне фото читаємо раз. Невдалу спробу не
 * запамʼятовуємо: наступне опитування карти спробує ще раз, а поки на маркері силует.
 */
export const portraitFor = (url: string): Promise<number> => {
  let index = indexByUrl.get(url);
  if (!index) {
    index = decodePhoto(url).catch(() => {
      indexByUrl.delete(url);
      return NO_PORTRAIT;
    });
    indexByUrl.set(url, index);
  }
  return index;
};

/**
 * Людина, готова до карти: `avatarIndex` за її фото. Кожен, хто стає на карту (список карти, власний профіль, відгуки
 * на запит), проходить тут, бо маркер малюється за номером, а картка — за `photo`.
 */
export const withPortrait = async (person: Performer): Promise<Performer> => ({
  ...person,
  avatarIndex: person.photo ? await portraitFor(person.photo) : NO_PORTRAIT,
});

type Circle = { x: number; y: number; radius: number };

const drawSilhouette = (context: CanvasRenderingContext2D, { x, y, radius }: Circle) => {
  context.fillStyle = "#e6eef0";
  context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  context.fillStyle = "#a3bdb0";
  context.beginPath();
  context.arc(x, y - radius * 0.2, radius * 0.36, 0, Math.PI * 2);
  context.fill();
  context.beginPath();
  context.arc(x, y + radius * 0.92, radius * 0.66, 0, Math.PI * 2);
  context.fill();
};

export const drawPortrait = (context: CanvasRenderingContext2D, index: number, circle: Circle) => {
  const { x, y, radius } = circle;
  context.save();
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.clip();
  const photo = photos.get(index);
  if (photo) {
    // Фото квадратне, але про всяк випадок беремо середину.
    const side = Math.min(photo.naturalWidth, photo.naturalHeight);
    context.drawImage(photo, (photo.naturalWidth - side) / 2, (photo.naturalHeight - side) / 2, side, side, x - radius, y - radius, radius * 2, radius * 2);
  } else {
    drawSilhouette(context, circle);
  }
  context.restore();
};

/**
 * Маркер-портрет на полотні 192×192: фото у світлому кільці й маленький
 * якір знизу. MapLibre бере його як зображення символу.
 */
export const createPortraitCanvas = (index: number, selected = false) => {
  const canvas = document.createElement("canvas");
  canvas.width = PORTRAIT_SIZE;
  canvas.height = PORTRAIT_SIZE;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is unavailable");
  // Фото й маленький якір з'єднані в один «живий» маркер. Контур
  // залишає портрет упізнаваним навіть у найменшому платному рівні.
  context.fillStyle = "#ffffff";
  context.beginPath();
  context.arc(96, 83, 72, 0, Math.PI * 2);
  context.fill();
  drawPortrait(context, index, { x: 96, y: 83, radius: 65 });
  context.strokeStyle = "#ffffff";
  context.lineWidth = 8;
  context.beginPath();
  context.arc(96, 83, 69, 0, Math.PI * 2);
  context.stroke();
  context.strokeStyle = selected ? "#e9a26d" : "#a3bdb0";
  context.lineWidth = selected ? 10 : 5;
  context.beginPath();
  context.arc(96, 83, 75, 0, Math.PI * 2);
  context.stroke();
  context.fillStyle = selected ? "#e9a26d" : "#a3bdb0";
  context.beginPath();
  context.moveTo(82, 152);
  context.quadraticCurveTo(96, 183, 110, 152);
  context.closePath();
  context.fill();
  context.fillStyle = "#ffffff";
  context.beginPath();
  context.arc(96, 162, 4, 0, Math.PI * 2);
  context.fill();
  return canvas;
};
