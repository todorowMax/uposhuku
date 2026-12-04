// lib/ui/chunk-reload.ts
//
// Після викладки старий чанк зникає з Workers, а відкрита вкладка ще просить
// його: `ChunkLoadError`. Один перезапуск сторінки це лікує, тож екран падіння
// спершу пробує його, і лише якщо не вийшло, показує помилку.

const CHUNK_ERROR = /ChunkLoadError|Failed to load chunk|Loading chunk [\w-]+ failed|Importing a module script failed|error loading dynamically imported module/i;
const STORAGE_KEY = "chunk-reload-at";
const RELOAD_GAP_MS = 60_000;

export const isChunkLoadError = (error: Pick<Error, "name" | "message">): boolean => CHUNK_ERROR.test(`${error.name}: ${error.message}`);

/**
 * Перезавантажує сторінку, але не частіше разу на хвилину: якщо чанк не
 * підвантажується й після перезапуску, це вже не застаріла вкладка, і цикл
 * лише ховав би проблему. Повертає `true`, коли перезапуск запущено.
 */
export const reloadOnceForChunkError = (now: number = Date.now()): boolean => {
  try {
    const last = Number(window.sessionStorage.getItem(STORAGE_KEY) ?? 0);
    if (now - last < RELOAD_GAP_MS) return false;
    window.sessionStorage.setItem(STORAGE_KEY, String(now));
  } catch {
    // Сховище закрите (приватний режим): без захисту від циклу не перезапускаємо.
    return false;
  }
  window.location.reload();
  return true;
};

/** Що додати до звіту, щоб причину можна було довести, а не вгадувати. */
export const errorContext = (): { ua: string; online: boolean; visibility: DocumentVisibilityState } => ({
  ua: navigator.userAgent,
  online: navigator.onLine,
  visibility: document.visibilityState,
});
