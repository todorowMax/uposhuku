"use client";

import { Button } from "@/components/ui/button";
import { Field, Textarea } from "@/components/ui/input";
import type { ModeratorMessageTypes } from "@/lib/admin/moderator-message";
import { CHAT_TEXT_MAX, SUPPORT_MESSAGE_AUTHOR } from "@/lib/chat/types";
import { useModeratorMessage } from "./use-moderator-message";

export const ModeratorMessageForm = ({ target }: { target: ModeratorMessageTypes.Case }) => {
  const { text, setText, send, sending, feedback } = useModeratorMessage(target);
  return (
    <form className="mt-4 grid gap-3" onSubmit={(event) => {
      event.preventDefault();
      void send();
    }}>
      <Field label={`Повідомлення від «${SUPPORT_MESSAGE_AUTHOR}»`} htmlFor="moderator-message">
        <Textarea
          id="moderator-message"
          rows={4}
          maxLength={CHAT_TEXT_MAX}
          value={text}
          readOnly={sending}
          aria-describedby="moderator-message-audience"
          onChange={(event) => setText(event.target.value)}
        />
      </Field>
      <p className="adm-muted" id="moderator-message-audience">Повідомлення побачать замовник і виконавець у своєму спільному чаті.</p>
      {feedback?.kind === "error" && <p role="alert" className="auth-error">{feedback.text}</p>}
      {feedback?.kind === "sent" && <p role="status" className="adm-muted">{feedback.text}</p>}
      <Button type="submit" disabled={sending || !text.trim()}>{sending ? "Надсилаємо…" : "Надіслати в чат"}</Button>
    </form>
  );
};
