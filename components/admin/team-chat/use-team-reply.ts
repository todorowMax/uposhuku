"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

export const useTeamReply = (conversationId: string) => {
  const router = useRouter();
  const [text, setText] = useState("");
  const [state, setState] = useState<"idle" | "sending" | "sent" | "failed">("idle");
  const pending = useRef(false);

  const send = async () => {
    const body = text.trim();
    if (pending.current || !body) return;
    pending.current = true;
    setState("sending");
    try {
      const response = await fetch(`/api/admin/team/inbox/${encodeURIComponent(conversationId)}/messages`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text: body }),
      });
      if (!response.ok) {
        setState("failed");
        return;
      }
      setText("");
      setState("sent");
      router.refresh();
    } catch {
      setState("failed");
    } finally {
      pending.current = false;
    }
  };

  return { text, setText, state, send };
};
