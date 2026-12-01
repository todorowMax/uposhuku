// lib/profile/letter-avatar.ts
//
// Аватар для людини без фото: перша літера імені на темному колі, як кружечок акаунта в меню. Це SVG у data URL, тож
// одна картинка годиться і для CSS-фону, і для <img>, і для полотна карти. Сервер її не зберігає.

/** Ті самі кольори, що в `.account-avatar` (--ocean і білий): CSS-змінні всередину data URL не дотягуються. */
const BACKGROUND = "#00364a";
const FOREGROUND = "#ffffff";
const SIDE = 192;

/** Перша літера чи цифра імені великою; без жодної «?». */
export const initialOf = (name: string): string => (/[\p{L}\p{N}]/u.exec(name)?.[0] ?? "?").toUpperCase();

export const letterAvatarUrl = (name: string): string => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${SIDE}" height="${SIDE}" viewBox="0 0 100 100"><rect width="100" height="100" fill="${BACKGROUND}"/><text x="50" y="50" dy="0.35em" text-anchor="middle" font-family="system-ui, sans-serif" font-size="44" font-weight="600" fill="${FOREGROUND}">${initialOf(name)}</text></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
};
