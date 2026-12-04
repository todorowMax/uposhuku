// lib/placement/types.ts
//
// Оплати розміщення: контракт сервера й клієнта.

import type { PlacementTier } from "@/lib/map/types";
import type { PaidTier, TierPrices } from "./pricing";

export interface Payment {
  id: string;
  amount: number;
  createdAt: string;
  /** Рівень після цього платежу. */
  tierAfter: PlacementTier;
}

export interface Placement {
  /** Скільки сплачено разом. */
  total: number;
  /** Грошовий рівень і ручний мінімум розраховуються окремо. */
  paidTier: PlacementTier;
  grantedTier: PaidTier | null;
  /** Видимий рівень: більший з грошового й ручного. */
  tier: PlacementTier;
  /** Скільки сумарно треба мати, щоб зараз стояти на кожному платному рівні. */
  prices: TierPrices;
  payments: Payment[];
}

/** Рахунок Monobank, на сторінку оплати якого ведемо людину. */
export interface PlacementInvoice {
  id: string;
  pageUrl: string;
}

export interface PendingPlacementInvoice {
  id: string;
  amount: number;
  status: "creating" | "created" | "processing" | "hold";
}

export interface PlacementOverview {
  placement: Placement;
  pendingInvoice: PendingPlacementInvoice | null;
  offerVersion: string;
}

/** Статуси рахунку від банку; фінальні: success, failure, expired, reversed. */
export type InvoiceStatus = "creating" | "created" | "processing" | "hold" | "success" | "failure" | "reversed" | "expired";

export interface InvoiceCheck {
  status: InvoiceStatus;
  placement: Placement;
}
