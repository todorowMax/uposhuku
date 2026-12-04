"use client";

import { useRef, useState } from "react";
import { Plus, Loader2, Trash2 } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { FileInput } from "@/components/ui/file-input";
import { compressWorkImageDataUrl } from "@/lib/images/compress";
import { isImageFile } from "@/lib/images/decode";

/** Відсікаємо заздалегідь неосяжне: RAW, панорами, знімки екрана 8K. */
const MAX_SOURCE_BYTES = 25 * 1024 * 1024;

export namespace WorkImageFieldTypes {
  export type Props = {
    id: string;
    /** Адреса вже збереженої картинки, data URL нової або порожньо. */
    value: string;
    title: string;
    onChange: (image: string) => void;
  };
}

/** Картинка роботи: вибрати, замінити, прибрати. Стискаємо в браузері, на сервер їде разом із профілем. */
export const WorkImageField = ({ id, value, title, onChange }: WorkImageFieldTypes.Props) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = async (file: File) => {
    setError(null);
    if (file.size > MAX_SOURCE_BYTES) {
      setError("Картинка завелика, оберіть іншу.");
      return;
    }
    if (!(await isImageFile(file))) {
      setError("Це не схоже на картинку. Підійде JPEG, PNG, WebP чи знімок з айфона.");
      return;
    }
    setBusy(true);
    try {
      onChange(await compressWorkImageDataUrl(file));
    } catch {
      setError("Не вдалося підготувати картинку. Спробуйте іншу.");
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className="mt-2">
      <p id={`${id}-label`} className="pe-label">
        Картинка проєкту <span className="font-normal text-ink-muted">(необов&apos;язково)</span>
      </p>
      {value && (
        // eslint-disable-next-line @next/next/no-img-element -- data URL або наш /api/uploads
        <img src={value} alt={title ? `Картинка роботи «${title}»` : "Картинка роботи"} className="mb-2 max-h-40 w-full rounded-lg border border-line object-cover sm:w-auto" />
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="quiet" onClick={() => inputRef.current?.click()} disabled={busy} aria-describedby={`${id}-label`}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
          {value ? "Замінити картинку" : "Додати картинку"}
        </Button>
        {value && (
          <Button variant="bare" onClick={() => onChange("")} disabled={busy} className="auth-link inline-flex items-center gap-1 text-xs">
            <Trash2 className="size-3.5" />
            Прибрати
          </Button>
        )}
      </div>
      {error && (
        <p role="alert" className="auth-error mt-1">
          {error}
        </p>
      )}
      <FileInput ref={inputRef} id={id} accept="image/*" onChange={(event) => event.target.files?.[0] && void pick(event.target.files[0])} />
    </div>
  );
};
