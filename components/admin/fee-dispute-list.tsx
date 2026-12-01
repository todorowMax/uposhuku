// Черга відкритих спорів щодо комісії за фактом. Без стану, рендериться на сервері.

import Link from "next/link";
import { formatMoney, formatStamp } from "@/lib/admin/format";
import type { FeeDisputeView } from "@/lib/admin/types";

const SIDE = { customer: "замовник", performer: "виконавець" } as const;

export const FeeDisputeList = ({ items }: { items: FeeDisputeView[] }) =>
  items.length === 0 ? (
    <p className="adm-empty">Відкритих спорів щодо комісії немає.</p>
  ) : (
    <ul className="adm-list">
      {items.map((item) => (
        <li key={item.id}>
          <Link href={`/admin/fee-disputes/${item.id}`} className="adm-item">
            <div className="adm-item-head">
              <span className="adm-item-title">Етап «{item.stageTitle}»</span>
              <span className="adm-item-sum">{formatMoney(item.stageAmount)}</span>
            </div>
            <p className="adm-item-meta">
              <span className="adm-num">{item.number}</span> · спір відкрив {SIDE[item.side]} · {item.bookedKop === null ? "комісію ще не записано" : "комісію записано"}
            </p>
            <div className="adm-item-foot">
              <span className="deal-chip" data-tone="todo">
                Відкрито
              </span>
              <span className="adm-item-when">з {formatStamp(item.createdAt)}</span>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
