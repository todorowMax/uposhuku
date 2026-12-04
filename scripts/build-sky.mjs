// Зоряне небо для головної й 404: векторне, детерміноване, до ~20 КБ.
// Запуск: node scripts/build-sky.mjs  ->  public/map/sky.svg
import { writeFileSync } from "node:fs";

const W = 1600;
const H = 900;
let seed = 20261204;
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-9)) * Math.cos(2 * Math.PI * rnd());
const f = (n) => String(Math.round(n * 10) / 10);

// Смуга Чумацького Шляху: нахилена лінія через кадр.
const angle = -0.36;
const cx = W * 0.5;
const cy = H * 0.34;
const along = (t) => [cx + Math.cos(angle) * t, cy + Math.sin(angle) * t];

const tints = ["#ffffff", "#cfe0ff", "#ffe9d2", "#bcd2ff"];
const groups = new Map();
const add = (x, y, r, tint, op) => {
  const key = `${tint}|${op}`;
  if (!groups.has(key)) groups.set(key, []);
  groups.get(key).push(`<circle cx="${Math.round(x)}" cy="${Math.round(y)}" r="${f(r)}"/>`);
};

// Розсіяні зорі: багато дрібних, мало великих.
for (let i = 0; i < 400; i++) {
  const x = rnd() * W;
  const y = rnd() * H;
  const r = 0.35 + Math.pow(rnd(), 3.2) * 1.25;
  add(x, y, r, tints[Math.floor(rnd() * tints.length)], [0.45, 0.7, 0.95][Math.floor(rnd() * 3)]);
}
// Щільний пил уздовж смуги.
for (let i = 0; i < 120; i++) {
  const [bx, by] = along((rnd() - 0.5) * 2100);
  const nx = -Math.sin(angle);
  const ny = Math.cos(angle);
  const d = gauss() * 95;
  add(bx + nx * d, by + ny * d, 0.3 + rnd() * 0.5, tints[Math.floor(rnd() * 2)], [0.35, 0.6][Math.floor(rnd() * 2)]);
}

const bands = [];
for (let i = 0; i < 9; i++) {
  const [x, y] = along(-780 + i * 195 + (rnd() - 0.5) * 60);
  const rx = 420 + rnd() * 160;
  const ry = 150 + rnd() * 80;
  bands.push(
    `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(ry)}" transform="rotate(${f((angle * 180) / Math.PI)} ${f(x)} ${f(y)})" fill="url(#m${i % 2})"/>`
  );
}

// Яскраві зорі з м'яким ореолом.
const bright = [];
for (let i = 0; i < 11; i++) {
  const x = 60 + rnd() * (W - 120);
  const y = 40 + rnd() * (H * 0.62);
  const tint = i % 3 === 0 ? "#ffe2bd" : i % 3 === 1 ? "#d4e4ff" : "#ffffff";
  const r = 1.5 + rnd() * 1.1;
  bright.push(`<circle cx="${f(x)}" cy="${f(y)}" r="${f(r * 9)}" fill="url(#h)" opacity=".75"/><circle cx="${f(x)}" cy="${f(y)}" r="${f(r)}" fill="${tint}"/>`);
}

const stars = [...groups.entries()]
  .map(([key, list]) => {
    const [tint, op] = key.split("|");
    return `<g fill="${tint}" fill-opacity="${op}">${list.join("")}</g>`;
  })
  .join("");

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice"><defs><radialGradient id="m0"><stop offset="0" stop-color="#8fa9e0" stop-opacity=".1"/><stop offset=".55" stop-color="#5d78c4" stop-opacity=".04"/><stop offset="1" stop-color="#5d78c4" stop-opacity="0"/></radialGradient><radialGradient id="m1"><stop offset="0" stop-color="#d9b8c8" stop-opacity=".07"/><stop offset=".6" stop-color="#8a74b8" stop-opacity=".03"/><stop offset="1" stop-color="#8a74b8" stop-opacity="0"/></radialGradient><radialGradient id="h"><stop offset="0" stop-color="#cfe0ff" stop-opacity=".55"/><stop offset=".35" stop-color="#9fb8f0" stop-opacity=".16"/><stop offset="1" stop-color="#9fb8f0" stop-opacity="0"/></radialGradient><radialGradient id="v" cx=".5" cy=".45" r=".8"><stop offset="0" stop-color="#0b1426"/><stop offset="1" stop-color="#02040a"/></radialGradient></defs><rect width="${W}" height="${H}" fill="url(#v)"/>${bands.join("")}${stars}${bright.join("")}</svg>\n`;
writeFileSync("public/map/sky.svg", svg);
console.log("sky.svg", svg.length, "bytes");
