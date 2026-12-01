// Боржники комісії за фактом: борг, прострочена частина й строк. Без стану, рендериться на сервері.

import Link from "next/link";
import type { FeeDebtorRow } from "@/lib/admin/types";
import { formatKop } from "@/lib/deals/price";
import { dueText } from "@/lib/fees/view";

export const FeeDebtorList = ({ items }: { items: FeeDebtorRow[] }) =>
  items.length === 0 ? (
    <p className="adm-empty">Боржників немає.</p>
  ) : (
    <ul className="adm-list">
      {items.map((item) => (
        <li key={item.userId}>
          <Link href={`/admin/fee-debtors/${item.userId}`} className="adm-item">
            <div className="adm-item-head">
              <span className="adm-item-title">{item.email ?? "Видалений акаунт"}</span>
              <span className="adm-item-sum">{formatKop(item.balanceKop)}</span>
            </div>
            <p className="adm-item-meta">{item.name ?? item.userId}</p>
            <div className="adm-item-foot">
              <span className="deal-chip" data-tone={item.overdueKop > 0 ? "late" : undefined}>
                {item.overdueKop > 0 ? `Прострочено ${formatKop(item.overdueKop)}` : "Строк не минув"}
              </span>
              <span className="adm-item-when">{item.dueAt ? `Строк ${dueText(item.dueAt)}` : "Увесь борг на розгляді"}</span>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
