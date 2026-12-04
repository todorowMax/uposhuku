// lib/admin/types.ts
//
// Що адмінка показує про спори: спільні типи сервера й сторінок.

import type { ComplaintReason } from "@/lib/deals/complaints";
import type { Deal, FeeDecision, FeeSide, ModeratorAction } from "@/lib/deals/types";
import type { DealTimeline } from "./deal-timeline";

export const DECISION_LABEL: Record<ModeratorAction, string> = {
  release: "Виплатити виконавцю",
  refund: "Повернути замовнику",
  rework: "Повернути на доопрацювання",
  partial: "Виплатити частину",
};

export const DECISION_COMMENT_MIN = 10;
export const DECISION_COMMENT_MAX = 1000;

export interface DisputeParty {
  /** Немає акаунта: демо-виконавець із карти. */
  demo: boolean;
  userId: string | null;
  name: string;
  email: string | null;
  specialty: string;
  city: string;
  bio: string;
  photo: string;
  published: boolean;
  joinedAt: string | null;
  lastLoginAt: string | null;
}

export interface DisputeRow {
  dealId: string;
  number: string;
  title: string;
  total: number;
  stageTitle: string;
  stageAmount: number;
  method: Deal["method"];
  customerName: string;
  performerName: string;
  openedAt: string;
  /** Кінець холду відкритого етапу; лише для safe. */
  holdUntil: string | null;
  /** Є, коли спір уже розв'язано. */
  decision: { action: ModeratorAction; at: string } | null;
}

export interface DisputeMessage {
  id: string;
  from: "customer" | "performer" | "support";
  kind: "text" | "system";
  text: string;
  at: string;
  contextId: string | null;
  photos: string[];
}

export interface DecisionLogRow {
  id: string;
  stageId: string;
  action: ModeratorAction;
  comment: string;
  adminEmail: string;
  at: string;
}

/** Скарга на пряму угоду, як її бачить модератор. */
export interface ComplaintView {
  id: string;
  dealId: string;
  stageId: string;
  stageTitle: string;
  side: "customer" | "performer";
  reason: ComplaintReason;
  text: string;
  status: "open" | "closed";
  createdAt: string;
  closedAt: string | null;
  closedByEmail: string | null;
  closeComment: string | null;
}

export interface DisputeCard {
  deal: Deal;
  title: string;
  customer: DisputeParty;
  performer: DisputeParty;
  conversationId: string | null;
  messages: DisputeMessage[];
  log: DecisionLogRow[];
  timeline: DealTimeline;
  complaints: ComplaintView[];
  /** Етап у спорі, якщо він ще відкритий. */
  openStageId: string | null;
}

export const FEE_DECISION_LABEL: Record<FeeDecision, string> = { paid: "Платіж був", not_paid: "Платежу не було" };

/** Спір щодо комісії за фактом, як його бачить модератор. */
export interface FeeDisputeView {
  id: string;
  dealId: string;
  number: string;
  stageTitle: string;
  stageAmount: number;
  side: FeeSide;
  reason: string;
  status: "open" | FeeDecision;
  createdAt: string;
  decidedAt: string | null;
  decidedByEmail: string | null;
  decideComment: string | null;
  /** Записана комісія за цим нарахуванням, копійки; null, поки в журналі її немає. */
  bookedKop: number | null;
}

/** Боржник комісії за фактом у списку модератора. Суми в копійках. */
export interface FeeDebtorRow {
  userId: string;
  /** null для видаленого акаунта: його пошти ми не маємо. */
  email: string | null;
  name: string | null;
  deleted: boolean;
  balanceKop: number;
  overdueKop: number;
  /** ISO; null, коли весь борг під спором. */
  dueAt: string | null;
}
