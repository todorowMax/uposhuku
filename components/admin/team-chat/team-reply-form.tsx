"use client";

import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/input";
import { CHAT_TEXT_MAX } from "@/lib/chat/types";
import { useTeamReply } from "./use-team-reply";

export const TeamReplyForm = ({ conversationId }: { conversationId: string }) => {
  const form = useTeamReply(conversationId);
  const sending = form.state === "sending";
  return (
    <form className="grid gap-3" onSubmit={(event) => {
      event.preventDefault();
      void form.send();
    }}>
      <Field label="Відповідь від команди Findlyfy" htmlFor="team-reply">
        <Textarea id="team-reply" rows={4} maxLength={CHAT_TEXT_MAX} value={form.text} disabled={sending} onChange={(event) => form.setText(event.target.value)} />
      </Field>
      {form.state === "failed" && <p role="alert" className="auth-error">Не вдалося надіслати повідомлення. Оновіть розмову перед повторною спробою.</p>}
      {form.state === "sent" && <p role="status" className="adm-muted">Відповідь надіслано.</p>}
      <Button type="submit" disabled={sending || !form.text.trim()}>{sending ? "Надсилаємо…" : "Надіслати"}</Button>
    </form>
  );
};
