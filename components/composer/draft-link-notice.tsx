"use client";

import type { DraftIssue, useDraftLinkImport } from "@/components/composer/use-draft-link-import";
import { Button } from "@/components/ui/button";
import { retryDraftLink } from "@/lib/requests/draft-link-client";

export namespace DraftLinkNoticeTypes {
  export type Props = {
    status: Pick<ReturnType<typeof useDraftLinkImport>,
      "link" | "issue" | "stale" | "attempt" | "expiredDate" | "storedWithFiles" | "retry" | "recover" | "dismiss" | "pendingReview" | "reviewPending">;
  };
}

const ISSUE = {
  busy: "Завершіть поточну дію, тоді відкрийте чернетку.",
  files: "Щоб змінити чернетку, спершу приберіть файли.",
  storage: "Не вдалося зберегти чернетку. Скопіюйте текст перед виходом.",
  limit: "Досягнуто ліміту чернеток. Ваш текст залишився в редакторі.",
  stale: "Чернетка змінилася в іншій вкладці.",
  confirm_again: "Перед публікацією ще раз перевірте запит і підтвердьте дію.",
} satisfies Record<DraftIssue, string>;

export const DraftLinkNotice = ({ status }: DraftLinkNoticeTypes.Props) => {
  const { link, issue, stale, attempt, expiredDate, storedWithFiles, retry, recover, dismiss, pendingReview, reviewPending } = status;
  const linkError = link.kind === "error";
  const message = linkError ? "Не вдалося відкрити посилання. Воно недійсне, прострочене або тимчасово недоступне." : issue && ISSUE[issue];
  return (
    <div className="min-w-0 space-y-2 break-words text-sm text-ink-muted">
      {message && <p role="alert">{message}</p>}
      {pendingReview && <Button variant="link" onClick={reviewPending}>Відновити чернетку</Button>}
      {linkError && (
        <div className="flex flex-wrap gap-2">
          {link.retryable && <Button variant="link" onClick={retryDraftLink}>Спробувати ще раз</Button>}
          <Button variant="link" onClick={dismiss}>Закрити</Button>
        </div>
      )}
      {stale && <Button variant="link" onClick={recover}>Зберегти мої правки</Button>}
      {!stale && link.kind === "incoming" && (
        <div className="flex flex-wrap gap-2">
          <Button variant="link" onClick={retry}>{issue ? "Спробувати ще раз" : "Відкрити чернетку"}</Button>
          <Button variant="link" onClick={dismiss}>Закрити</Button>
        </div>
      )}
      {storedWithFiles && (
        <>
          <p>Не вдалося відновити файли. Скопіюйте опис і додайте файли знову.</p>
          <details className="max-h-40 overflow-auto">
            <summary className="cursor-pointer">Показати збережену чернетку</summary>
            <p className="whitespace-pre-wrap break-words">{storedWithFiles.text}</p>
            <p>Теги: {storedWithFiles.tags.map((tag) => tag.label).join(", ") || "не вказано"}.</p>
            <p>Файлів: {storedWithFiles.files.length}. Бюджет: {storedWithFiles.budget ?? "не вказано"}. Місто: {storedWithFiles.cityId ?? "не вказано"}. Термін: {storedWithFiles.deadlineDate ?? storedWithFiles.deadline ?? "не вказано"}.</p>
          </details>
        </>
      )}
      {attempt?.result === "failed" && <p role="alert">Не вдалося опублікувати запит. Опис збережено. Спробуйте ще раз.</p>}
      {expiredDate && <p>Дата {expiredDate} вже минула. Оберіть новий термін.</p>}
    </div>
  );
};
