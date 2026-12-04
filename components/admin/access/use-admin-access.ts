"use client";
import { useState } from "react";

type Invite = { email: string; createdAt: number };
export const useAdminAccess = (initial: Invite[]) => {
  const [invites, setInvites] = useState(initial);
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const change = async (action: "add" | "remove", address: string) => {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin/access", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, email: address, code }) });
      if (!response.ok) throw new Error();
      const result = await response.json() as { notificationSent: boolean };
      setNotice(result.notificationSent ? "Доступ змінено. Лист надіслано." : "Доступ змінено, але лист надіслати не вдалося. Повідомте людину окремо.");
      const next = await fetch("/api/admin/access", { cache: "no-store" });
      const data = await next.json() as { invites: Invite[] };
      setInvites(data.invites); setCode(""); setEmail("");
    } catch { setError("Не вдалося змінити доступ. Перевірте пошту і код та спробуйте ще раз."); }
    finally { setBusy(false); }
  };
  return { invites, email, setEmail, code, setCode, error, notice, busy, change };
};
