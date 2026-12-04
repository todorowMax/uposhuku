"use client";

import { useAdminAccess } from "./use-admin-access";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Invite = { email: string; createdAt: number };
export const AdminAccessForm = ({ initial }: { initial: Invite[] }) => {
  const { invites, email, setEmail, code, setCode, error, notice, busy, change } = useAdminAccess(initial);
  return <section className="adm-card grid max-w-xl gap-4">
    <p>Запрошені мають доступ до розділів адмінки, але не можуть керувати адміністраторами. Адресу входу передайте окремо.</p>
    <label className="grid gap-2">Пошта адміністратора<Input type="email" value={email} onChange={event => setEmail(event.target.value)} /></label>
    <label className="grid gap-2">Ваш код автентифікатора<Input value={code} onChange={event => setCode(event.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={6} /></label>
    <Button disabled={busy || !email || !code} onClick={() => change("add", email)}>Надати доступ</Button>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <h2 className="adm-h2">Запрошені адміністратори</h2>
    {invites.length === 0 ? <p>Запрошень поки немає.</p> : <ul className="grid gap-3">{invites.map(invite => <li className="flex flex-wrap items-center justify-between gap-2" key={invite.email}><span className="break-all">{invite.email}</span><Button variant="secondary" disabled={busy || !code} onClick={() => change("remove", invite.email)}>Відкликати доступ</Button></li>)}</ul>}
    <p className="adm-muted">Щоб відкликати доступ, введіть вище свій поточний код і натисніть кнопку біля адреси.</p>
  </section>;
};
