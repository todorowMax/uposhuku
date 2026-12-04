"use client";

import { useFactorForm } from "./use-factor-form";
import { encode } from "uqr";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export const FactorForm = ({ email, active, legacy, verified }: { email: string; active: boolean; legacy: boolean; verified: boolean }) => {
  const { secret, code, setCode, busy, error, notice, mode, submit } = useFactorForm({ active, legacy, verified });
  const needsCode = mode !== "begin" || active || legacy;
  const buttonLabel = busy ? "Зачекайте…" : { verify: "Увійти", confirm: "Підтвердити", begin: active || legacy ? "Замінити" : "Підключити" }[mode];
  const uri = secret ? `otpauth://totp/${encodeURIComponent(`Findlyfy:${email}`)}?secret=${secret}&issuer=Findlyfy&digits=6&period=30` : "";
  const qr = uri ? encode(uri, { border: 4 }) : null;
  if (notice) return <div className="adm-card grid max-w-xl gap-4"><p role="status">{notice}</p><a className="adm-bar-link" href="/admin">До адмінки</a></div>;
  return (
    <form onSubmit={submit} className="adm-card grid max-w-xl gap-4">
      {mode === "verify" && <p>Введіть поточний код з вашого автентифікатора.</p>}
      {mode === "begin" && <p>{active || legacy ? "Щоб замінити автентифікатор, підтвердьте поточний код. Старий працюватиме, доки не підтвердите новий." : "Додайте особистий автентифікатор для доступу до адмінки."}</p>}
      {qr && <><p>Відскануйте QR-код у застосунку автентифікатора або введіть ключ вручну.</p>
        <svg role="img" aria-label="QR-код для автентифікатора" viewBox={`0 0 ${qr.size} ${qr.size}`} width="220" height="220" className="max-w-full bg-white" shapeRendering="crispEdges">
          {qr.data.flatMap((row, y) => row.map((dark, x) => dark && <rect key={`${x}-${y}`} x={x} y={y} width="1" height="1" fill="black" />))}
        </svg>
        <p className="break-all"><strong>Ключ: </strong>{secret}</p><p>Збережіть ключ у безпечному місці. Після підтвердження він більше не показуватиметься.</p></>}
      {needsCode && <label className="grid gap-2">{mode === "confirm" ? "Код нового автентифікатора" : "Поточний код"}<Input value={code} onChange={event => setCode(event.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={6} required /></label>}
      {error && <p role="alert">{error}</p>}
      <Button type="submit" disabled={busy}>{buttonLabel}</Button>
    </form>
  );
};
