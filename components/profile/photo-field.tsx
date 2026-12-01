"use client";

import { useRef, useState } from "react";
import { Camera, Loader2, Trash2 } from "@/components/icons";
import { isImageFile } from "@/lib/images/decode";
import { compressSquareDataUrl } from "@/lib/images/compress";
import { letterAvatarUrl } from "@/lib/profile/letter-avatar";

/** Відсікаємо заздалегідь неосяжне: RAW, панорами, знімки екрана 8K. */
const MAX_SOURCE_BYTES = 25 * 1024 * 1024;

/**
 * Фото профілю: кружечок, як на карті. Стискаємо в браузері до відправки
 * (код з ukoshiku), HEIC з айфона теж читається.
 */
export function PhotoField({ value, name, onChange }: { value: string; name: string; onChange: (dataUrl: string) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Без фото показуємо те, що побачать інші: коло з першою літерою; поки немає й імені, порожнє місце під фото.
  const letter = !value && name.trim() ? letterAvatarUrl(name) : "";
  const empty = !value && !letter;

  const pick = async (file: File) => {
    setError(null);
    if (file.size > MAX_SOURCE_BYTES) {
      setError("Фото завелике, оберіть інше.");
      return;
    }
    if (!(await isImageFile(file))) {
      setError("Це не схоже на фото. Підійде JPEG, PNG, WebP чи знімок з айфона.");
      return;
    }
    setBusy(true);
    try {
      onChange(await compressSquareDataUrl(file));
    } catch {
      setError("Не вдалося прочитати фото. Спробуйте інше.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className="flex items-center gap-4">
      <div className="relative shrink-0">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          aria-label={value ? "Змінити фото" : "Додати фото"}
          className="pe-photo"
          data-empty={empty || undefined}
          style={letter || value ? { backgroundImage: `url("${value || letter}")` } : undefined}
        >
          {empty && (busy ? <Loader2 className="size-6 animate-spin" /> : <Camera className="size-6" />)}
        </button>
        {!empty && (
          <span className="pe-photo-badge" aria-hidden>
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Camera className="size-3.5" />}
          </span>
        )}
      </div>
      <div className="min-w-0 text-[12px] leading-relaxed text-ink-muted">
        <p>Фото необов&apos;язкове: без нього покажемо першу літеру імені. Зі справжнім фото обличчя вам довіряють більше.</p>
        {value && (
          <button type="button" onClick={() => onChange("")} className="auth-link mt-1 inline-flex items-center gap-1 text-[12px]">
            <Trash2 className="size-3.5" />
            Прибрати фото
          </button>
        )}
        {error && (
          <p role="alert" className="auth-error mt-1">
            {error}
          </p>
        )}
      </div>
      <input ref={inputRef} type="file" accept="image/*" hidden onChange={(event) => event.target.files?.[0] && void pick(event.target.files[0])} />
    </div>
  );
}
