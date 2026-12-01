// GET /api/fees — рахунок комісії за фактом поточної людини: баланс, строк, останні рядки журналу й рахунок банку в обробці.
// Прапорець `postpaid_fee` вимкнений і журнал порожній: enabled=false без даних. Якщо прапорець вимкнули, а записи
// лишились, людина їх бачить і може сплатити борг. `restriction`: що зараз обмежено через прострочення (lib/server/fee-gate.ts).

import { feeAccount, getPendingFeeInvoice, hasFeeEntries } from "@/lib/server/fee-repo";
import { feeRestrictionFor } from "@/lib/server/fee-gate";
import { featureEnabledFor } from "@/lib/server/features";
import { route } from "@/lib/server/route";

export const GET = route({ auth: "user" }, async ({ user }) => {
  const enabled = await featureEnabledFor("postpaid_fee", user.email);
  if (!enabled && !(await hasFeeEntries(user.id))) {
    return Response.json({ enabled: false, balanceKop: 0, dueAt: null, entries: [], pendingInvoice: null, restriction: null }, { headers: { "cache-control": "no-store" } });
  }
  const [account, pendingInvoice, restriction] = await Promise.all([feeAccount(user.id), getPendingFeeInvoice(user.id), feeRestrictionFor(user)]);
  return Response.json({ enabled, ...account, pendingInvoice, restriction }, { headers: { "cache-control": "no-store" } });
});
