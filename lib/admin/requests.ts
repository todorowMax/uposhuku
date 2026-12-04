// Запити в адмінці: типи, курсор, підписи станів. Спільне для сервера й клієнта.

export namespace AdminRequestsTypes {
  export type State = "open" | "closed" | "expired" | "hidden";
  export type Filter = "all" | State;
  export type Cursor = { at: number; id: string };
  export type Row = {
    id: string;
    text: string;
    authorId: string;
    authorName: string | null;
    state: State;
    createdAt: number;
    responses: number;
    hiddenReason: string | null;
  };
  export type Page = { items: Row[]; next: string | null };
  export type Stats = {
    total: number;
    byState: Record<State, number>;
    last7: number;
    last30: number;
    responses: number;
    daily: { day: string; total: number }[];
  };
}

export const REQUEST_FILTERS: { value: AdminRequestsTypes.Filter; label: string }[] = [
  { value: "all", label: "Усі" },
  { value: "open", label: "Відкриті" },
  { value: "closed", label: "Закриті" },
  { value: "expired", label: "Протерміновані" },
  { value: "hidden", label: "Приховані" },
];

export const REQUEST_STATE_LABEL: Record<AdminRequestsTypes.State, string> = {
  open: "Відкритий",
  closed: "Закритий",
  expired: "Протермінований",
  hidden: "Прихований",
};

export const isRequestFilter = (value: unknown): value is AdminRequestsTypes.Filter => REQUEST_FILTERS.some((item) => item.value === value);

export const encodeAdminRequestsCursor = ({ createdAt, id }: Pick<AdminRequestsTypes.Row, "createdAt" | "id">) => `${createdAt}:${id}`;

export const parseAdminRequestsCursor = (cursor: string): AdminRequestsTypes.Cursor | null => {
  const match = /^(\d{1,15}):([\w-]{1,64})$/.exec(cursor);
  return match ? { at: Number(match[1]), id: match[2] } : null;
};

export const HIDE_REASON_MAX = 300;
