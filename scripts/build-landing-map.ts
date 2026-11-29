// Кадр мапи для /pro-servis. Запуск: npx tsx scripts/build-landing-map.ts
import { createCanvas, GlobalFonts, loadImage, Path2D } from "@napi-rs/canvas";
import { writeFile } from "node:fs/promises";
import { cityById } from "../lib/map/cities";
import ukraine from "../lib/map/data/ukraine.geo.json";
import { MAP_PALETTE } from "../lib/map/palette";
import { STATIC_MAP } from "../lib/maplibre/static";

const WIDTH = 840;
const HEIGHT = 492;
const REGION = STATIC_MAP.region;
const RADIAN = Math.PI / 180;
const WEST = 19.3;
const EAST = 43.2;
const INK = "#102d37";
const WHITE = "#ffffff";

const mercatorY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * RADIAN) / 2));
const verticalSpan = ((EAST - WEST) * RADIAN * HEIGHT) / WIDTH;
const north = mercatorY(48.72) + verticalSpan / 2;
const south = north - verticalSpan;

const project = (lng: number, lat: number): [number, number] => [
  ((lng - WEST) / (EAST - WEST)) * WIDTH,
  ((north - mercatorY(lat)) / verticalSpan) * HEIGHT,
];

const main = async () => {
  const relief = await loadImage("public/map/region.webp");
  if (!GlobalFonts.registerFromPath("design/fonts/FixelVariable.ttf", "Fixel")) throw new Error("Fixel font unavailable");
  const canvas = createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext("2d");

  // Текстура вже в Меркаторі. Однаковий масштаб для осей, контуру й міст.
  const sourceX = (lng: number) => ((lng - REGION.lngMin) / (REGION.lngMax - REGION.lngMin)) * relief.width;
  const sourceY = (y: number) => ((mercatorY(REGION.latMax) - y) / (mercatorY(REGION.latMax) - mercatorY(REGION.latMin))) * relief.height;
  ctx.drawImage(relief, sourceX(WEST), sourceY(north), sourceX(EAST) - sourceX(WEST), sourceY(south) - sourceY(north), 0, 0, WIDTH, HEIGHT);
  ctx.fillStyle = WHITE;
  ctx.globalAlpha = 0.22;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  ctx.globalAlpha = 1;

  const outline = new Path2D();
  for (const polygon of ukraine.geometry.coordinates) {
    for (const ring of polygon) {
      ring.forEach(([lng, lat], index) => {
        const [x, y] = project(lng, lat);
        if (index === 0) outline.moveTo(x, y);
        else outline.lineTo(x, y);
      });
      outline.closePath();
    }
  }
  ctx.fillStyle = MAP_PALETTE.ukraineCap;
  ctx.globalAlpha = 0.27;
  ctx.fill(outline, "evenodd");
  ctx.globalAlpha = 1;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 6;
  ctx.stroke(outline);
  ctx.strokeStyle = MAP_PALETTE.ukraineSide;
  ctx.lineWidth = 2.6;
  ctx.stroke(outline);

  ctx.textBaseline = "middle";
  for (const id of ["lviv", "kharkiv"]) {
    const city = cityById(id);
    const [x, y] = project(city.lng, city.lat);
    ctx.beginPath();
    ctx.arc(x, y, 3.8, 0, Math.PI * 2);
    ctx.fillStyle = INK;
    ctx.fill();
    ctx.font = "600 25px Fixel";
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 5;
    const labelY = id === "kharkiv" ? y + 21 : y;
    ctx.strokeText(city.name, x + 10, labelY);
    ctx.fillText(city.name, x + 10, labelY);
  }

  const kyiv = cityById("kyiv");
  const [x, y] = project(kyiv.lng, kyiv.lat);
  const pin = new Path2D("M0 0 C-5 -10 -20 -23 -20 -36 A20 20 0 0 1 20 -36 C20 -23 5 -10 0 0 Z");
  ctx.save();
  ctx.translate(x, y);
  ctx.lineWidth = 4;
  ctx.strokeStyle = WHITE;
  ctx.fillStyle = MAP_PALETTE.ukraineStroke;
  ctx.fill(pin);
  ctx.stroke(pin);
  ctx.beginPath();
  ctx.arc(0, -36, 7, 0, Math.PI * 2);
  ctx.fillStyle = WHITE;
  ctx.fill();
  ctx.restore();
  ctx.font = "700 32px Fixel";
  ctx.lineWidth = 6;
  ctx.strokeText(kyiv.name, x + 15, y + 2);
  ctx.fillStyle = INK;
  ctx.fillText(kyiv.name, x + 15, y + 2);

  const webp = await canvas.encode("webp", 75);
  await writeFile("public/map/landing-ukraine.webp", webp);
  // На телефоні карта займає приблизно 300 CSS-пікселів. Даємо подвійний розмір для щільних екранів.
  const mobile = createCanvas(600, Math.round((600 * HEIGHT) / WIDTH));
  mobile.getContext("2d").drawImage(canvas, 0, 0, mobile.width, mobile.height);
  await writeFile("public/map/landing-ukraine-mobile.webp", await mobile.encode("webp", 70));
};

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
