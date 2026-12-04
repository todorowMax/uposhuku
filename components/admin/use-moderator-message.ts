"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import type { ModeratorMessageTypes } from "@/lib/admin/moderator-message";

type Feedback = { kind: "sent" | "error"; text: string };
const RETRY = "Не вдалося підтвердити надсилання. Спробуйте надіслати ще раз.";

export const useModeratorMessage = (target: ModeratorMessageTypes.Case) => {
  const router = useRouter();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const pending = useRef(false);
  const attempt = useRef<{ text: string; id: string } | null>(null);

  const send = async () => {
    const body = text.trim();
    if (pending.current || !body) return;
    if (attempt.current?.text !== body) attempt.current = { text: body, id: crypto.randomUUID() };
    pending.current = true;
    setSending(true);
    setFeedback(null);
    const path = [target.dealId, target.kind, target.caseId].map(encodeURIComponent).join("/");
    try {
      const response = await fetch(`/api/admin/case-messages/${path}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: body, requestId: attempt.current.id, openedAt: target.openedAt }),
      });
      if (!response.ok) {
        const error = response.status === 409 ? "Не вдалося надіслати. Оновіть сторінку та перевірте стан справи." : RETRY;
        setFeedback({ kind: "error", text: error });
        return;
      }
      attempt.current = null;
      setText("");
      setFeedback({ kind: "sent", text: "Повідомлення надіслано в чат." });
      router.refresh();
    } catch {
      setFeedback({ kind: "error", text: RETRY });
    } finally {
      pending.current = false;
      setSending(false);
    }
  };

  return { text, setText, send, sending, feedback };
};
