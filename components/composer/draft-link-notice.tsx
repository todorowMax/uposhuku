"use client";

import { Button } from "@/components/ui/button";
import type { DraftLinkState } from "@/lib/requests/draft-link-client";
import type { RequestDraft } from "@/lib/requests/types";

export namespace DraftLinkNoticeTypes {
  export type Props = {
    link: DraftLinkState; conflict: boolean; imported: boolean; storageFailed: boolean; failed: boolean;
    dateNotice: string | null; storedWithFiles: RequestDraft | null; canClear: boolean;
    onRetry: () => void; onDismiss: () => void; onApply: () => void; onClear: () => void;
  };
}

export const DraftLinkNotice = ({ link, conflict, imported, storageFailed, failed, dateNotice, storedWithFiles, canClear, onRetry, onDismiss, onApply, onClear }: DraftLinkNoticeTypes.Props) => (
  <div className="min-w-0 space-y-2 break-words text-sm text-ink-muted" role="status">
    {link.kind === "loading" && <p>Завантажуємо підготовлену чернетку…</p>}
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
      <p>У вас уже є чернетка або незавершена дія. Ми нічого не змінювали. Завершіть або очистіть її, перш ніж застосувати підготовлену.</p>
      <div className="flex flex-wrap gap-2">
        <Button variant="link" onClick={onApply}>Спробувати застосувати</Button>
        {canClear && <Button variant="link" onClick={onClear}>Очистити порожню збережену чернетку</Button>}
        <Button variant="link" onClick={onDismiss}>Залишити мою чернетку</Button>
      </div>
    </>}
    {imported && <p>Підготовлена чернетка. Перевірте й опублікуйте від свого імені.</p>}
    {imported && failed && <p role="alert">Не вдалося опублікувати запит. Чернетка збережена; спробуйте ще раз.</p>}
    {dateNotice && <p>{dateNotice}</p>}
    {storageFailed && <p>Браузер не зберігає чернетку. Скопіюйте текст перед входом або переходом на іншу сторінку.</p>}
  </div>
);
