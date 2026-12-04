"use client";
import { useState } from "react";

export const useFactorForm = ({ active, legacy, verified }: { active: boolean; legacy: boolean; verified: boolean }) => {
  const [secret, setSecret] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const mode = secret ? "confirm" : !verified && (active || legacy) ? "verify" : "begin";
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError("");
    try {
      const response = await fetch("/api/admin-auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: mode, code }) });
      if (!response.ok) throw new Error("Помилка підтвердження");
      const result = await response.json() as { secret?: string; notificationSent?: boolean };
      setCode("");
      if (result.secret) setSecret(result.secret);
      else if (mode === "confirm" && result.notificationSent === false) {
        setSecret("");
        setNotice("Автентифікатор підключено, але лист про зміну надіслати не вдалося. Зверніться до власника сервісу.");
      } else window.location.assign(mode === "verify" ? "/admin" : "/admin/security");
    } catch { setError("Не вдалося виконати дію. Перевірте код або повторіть спробу пізніше."); }
    finally { setBusy(false); }
  };
  return { secret, code, setCode, busy, error, notice, mode, submit };
};
