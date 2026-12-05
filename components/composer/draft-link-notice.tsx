"use client";

import type { DraftLinkConflict } from "@/components/composer/use-draft-link-import";
import { Button } from "@/components/ui/button";
import type { DraftLinkState } from "@/lib/requests/draft-link-client";
import type { RequestDraft } from "@/lib/requests/types";

export namespace DraftLinkNoticeTypes {
  export type Props = {
    link: DraftLinkState; conflict: DraftLinkConflict | null; fromLink: boolean; storageFailed: boolean; failed: boolean; swapFailed: boolean;
    expiredDate: string | null; storedWithFiles: RequestDraft | null; hasPrevious: boolean; restoreBlock: DraftLinkConflict | null; restoreFailure: DraftLinkConflict | null;
    onRetry: () => void; onDismiss: () => void; onApply: () => void; onRestorePrevious: () => void;
  };
}

const CONFLICT_MESSAGE = {
  replace: "У полі вже є інший запит. Якщо відкриєте запит із посилання, свій зможете повернути.",
  busy: "Завершіть поточну дію, перш ніж відкривати запит із посилання.",
  files: "Запит із файлами не можна замінити. Ваші дані не змінилися.",
  storage: "Не вдалося прочитати збережений запит. Ми нічого не змінили.",
  copies: "У браузері вже є два незавершені запити. Відкрийте один зі збережених або залиште поточний.",
} satisfies Record<DraftLinkConflict, string>;

const RESTORE_MESSAGE = {
  replace: "Попередній запит збережено.",
  busy: "Попередній запит збережено. Повернути його можна після завершення поточної дії.",
  files: "Попередній запит збережено. Повернути його можна, коли в полі немає файлів.",
  storage: "Не вдалося прочитати попередній запит у браузері.",
  copies: "У полі та в браузері різні запити. Ми нічого не змінили.",
} satisfies Record<DraftLinkConflict, string>;

export const DraftLinkNotice = ({ link, conflict, fromLink, storageFailed, failed, swapFailed, expiredDate,
  storedWithFiles, hasPrevious, restoreBlock, restoreFailure, onRetry, onDismiss, onApply, onRestorePrevious }: DraftLinkNoticeTypes.Props) => (
  <div className="min-w-0 space-y-2 break-words text-sm text-ink-muted" role="status">
    {link.kind === "loading" && <p>Відкриваємо запит…</p>}
    {link.kind === "error" && <>
      <p>Не вдалося відкрити посилання. Воно недійсне, прострочене або тимчасово недоступне.</p>
      <div className="flex flex-wrap gap-2">{link.retryable && <Button variant="link" onClick={onRetry}>Спробувати ще раз</Button>}<Button variant="link" onClick={onDismiss}>Закрити</Button></div>
    </>}
    {storedWithFiles && <>
      <p>Не вдалося відновити файли у формі. Чернетка збережена: скопіюйте текст і додайте файли знову.</p>
      <details className="max-h-40 overflow-auto">
        <summary className="cursor-pointer">Показати збережену чернетку</summary>
        <p className="whitespace-pre-wrap break-words">{storedWithFiles.text}</p>
        <p>Теги: {storedWithFiles.tags.map((tag) => tag.label).join(", ") || "не вказано"}.</p>
        <p>Файлів: {storedWithFiles.files.length}. Бюджет: {storedWithFiles.budget ?? "не вказано"}; місто: {storedWithFiles.cityId ?? "не вказано"}; термін: {storedWithFiles.deadlineDate ?? storedWithFiles.deadline ?? "не вказано"}.</p>
      </details>
    </>}
    {conflict && link.kind === "incoming" && <>
      <p>{CONFLICT_MESSAGE[conflict]}</p>
      <div className="flex flex-wrap gap-2">
        {conflict === "replace" && <Button variant="link" onClick={onApply}>Відкрити запит із посилання</Button>}
        <Button variant="link" onClick={onDismiss}>{conflict === "replace" ? "Залишити мій запит" : "Закрити"}</Button>
      </div>
    </>}
    {fromLink && !conflict && <p>Перевірте опис і опублікуйте запит.</p>}
    {hasPrevious && <div className="flex flex-wrap items-center gap-2">
      {restoreBlock ? <p>{RESTORE_MESSAGE[restoreBlock]}</p> :
        <Button variant="link" onClick={onRestorePrevious}>Повернути попередній запит</Button>}
    </div>}
    {restoreFailure && restoreFailure !== restoreBlock && <p>{RESTORE_MESSAGE[restoreFailure]}</p>}
    {failed && <p role="alert">Не вдалося опублікувати запит. Опис збережено. Спробуйте ще раз.</p>}
    {expiredDate && <p>Дата {expiredDate} вже минула. Оберіть новий термін.</p>}
    {swapFailed && <p role="alert">Не вдалося зберегти обидва запити в браузері. Ми нічого не змінили.</p>}
    {storageFailed && <p>Браузер не зберігає запит. Скопіюйте опис перед входом або переходом на іншу сторінку.</p>}
  </div>
);
