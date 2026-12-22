// scripts/build-maplibre-assets.ts
//
// Статичний перший кадр карти: усе, що потрібно на масштабі
// країни, лежить у нас і віддається одразу, без походів у мережу.
//
// 1. Текстури Землі (assets/textures/earth.webp і region.webp) у Web
//    Mercator. Вони в рівнокутній проєкції (широта лінійна), а MapLibre
//    тягне картинку між кутами лінійно в Меркаторі: без перепроєкції
//    Україна з'їхала б приблизно на 1° (близько 100 км).
// Підписи карта малює локальним FixelVariable.woff2 з public/fonts.
//
// Оригінали зберігаємо у git, компактну пару готуємо перед dev та build.
// Запуск: npm run map:assets

import { createCanvas, loadImage } from "@napi-rs/canvas";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { REGION } from "../lib/map/region";
import { STATIC_MAP } from "../lib/maplibre/static";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = resolve(root, "public/map");

const mercatorY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));

/**
 * Перепроєкція рядками: стовпці (довгота) лишаються, для кожного рядка
 * результату беремо рядок джерела на тій самій широті.
 */
type Texture = {
  file: string;
  bounds: { latMin: number; latMax: number };
  sourceLat: { top: number; bottom: number };
  width: number;
  name: string;
};

const toMercator = async ({ file, bounds, sourceLat, width: fullWidth, name }: Texture, compact: boolean) => {
  const scale = compact ? 0.5 : 1;
  const width = fullWidth * scale;
  const out = name + (compact ? "-compact.webp" : ".webp");
  const image = await loadImage(resolve(root, file));
  const yTop = mercatorY(bounds.latMax);
  const yBottom = mercatorY(bounds.latMin);
  // Висота зберігає пропорції пікселя в Меркаторі на середній широті.
  const degPerPx = (sourceLat.top - sourceLat.bottom) / image.height;
  const height = Math.round(scale * (yTop - yBottom) / ((degPerPx * Math.PI) / 180));
  const canvas = createCanvas(width, height);
  const context = canvas.getContext("2d");
  if (compact) context.imageSmoothingQuality = "high";
  for (let row = 0; row < height; row++) {
    const y = yTop - ((row + 0.5) / height) * (yTop - yBottom);
    const lat = (Math.atan(Math.sinh(y)) * 180) / Math.PI;
    const sourceRow = ((sourceLat.top - lat) / (sourceLat.top - sourceLat.bottom)) * image.height;
    context.drawImage(image, 0, Math.max(0, sourceRow - 0.5), image.width, 1, 0, row, width, 1);
  }
  const bytes = await canvas.encode("webp", 86);
  writeFileSync(resolve(outDir, out), bytes);
  console.log(`  ${out}: ${width}×${height}, ${(bytes.length / 1024).toFixed(0)} КБ`);
};

const main = async () => {
  mkdirSync(outDir, { recursive: true });

  const textures = [
    { file: "assets/textures/earth.webp", bounds: STATIC_MAP.world, sourceLat: { top: 90, bottom: -90 }, width: 4096, name: "world" },
    { file: "assets/textures/region.webp", bounds: STATIC_MAP.region, sourceLat: { top: REGION.latMax, bottom: REGION.latMin }, width: 3040, name: "region" },
  ];
  for (const texture of textures) {
    if (!process.argv.includes("--compact-only")) await toMercator(texture, false);
    await toMercator(texture, true);
  }
};

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
