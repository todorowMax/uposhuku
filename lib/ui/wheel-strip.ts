// lib/ui/wheel-strip.ts
//
// Коліщатко миші гортає горизонтальну стрічку вбік: інакше без тачпада до прихованих елементів не дістатися.
// Передається як `ref` самої стрічки (React зніме слухача сам). Тачпад і дотик гортають її без цього.

export const wheelStripRef = (strip: HTMLElement | null) => {
  if (!strip) return;
  const onWheel = (event: WheelEvent) => {
    if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;
    const max = strip.scrollWidth - strip.clientWidth;
    if (max <= 0) return;
    const next = strip.scrollLeft + event.deltaY;
    // На краю стрічки віддаємо прокрутку тому, що під нею.
    if ((next <= 0 && strip.scrollLeft <= 0) || (next >= max && strip.scrollLeft >= max)) return;
    event.preventDefault();
    event.stopPropagation();
    strip.scrollLeft = next;
  };
  strip.addEventListener("wheel", onWheel, { passive: false });
  return () => strip.removeEventListener("wheel", onWheel);
};
