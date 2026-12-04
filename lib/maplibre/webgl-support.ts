// lib/maplibre/webgl-support.ts
//
// Чи вміє браузер WebGL2: MapLibre 5 без нього падає під час new Map().
// Пробуємо на окремому полотні, щоб не зачепити контекст самої карти.

export const hasWebGL2 = (doc: Document = document): boolean => {
  try {
    const gl = doc.createElement("canvas").getContext("webgl2");
    if (!gl) return false;
    // Пробний контекст одразу звільняємо: у браузерів ліміт живих контекстів.
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
};
