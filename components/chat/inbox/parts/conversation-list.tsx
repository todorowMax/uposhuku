// components/chat/inbox/parts/conversation-list.tsx
//
// Колонка зі списком розмов: заголовок, кнопки «розгорнути» й «закрити», перемикач ролей (коли є переписки обох
// видів), фільтри, рядки розмов. Фільтри рахують і показують лише вибрану групу.

import { DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Maximize2, Minimize2, X } from "lucide-react";
import { hasBothRoles, inRole, type RoleFilter } from "@/lib/chat/role-groups";
import type { ConversationDto } from "@/lib/chat/types";
import { EVENTS, track } from "@/lib/telemetry/track";
import type { InboxFilter } from "../use-inbox";
import type { InboxSize } from "../use-inbox-motion";
import { ConversationRow } from "./conversation-row";
import { RoleTabs } from "./role-tabs";

const FILTERS: { id: InboxFilter; label: string }[] = [
  { id: "all", label: "Усі" },
  { id: "chat", label: "Чати" },
  { id: "deal", label: "Угоди" },
  { id: "done", label: "Завершені" },
];

export const ConversationList = ({
  items,
  activeId,
  role,
  filter,
  size,
  error,
  onRetry,
  onRole,
  onFilter,
  onOpen,
  onToggleSize,
  onClose,
}: {
  items: ConversationDto[];
  activeId: string | undefined;
  role: RoleFilter;
  filter: InboxFilter;
  size: InboxSize;
  /** Останнє оновлення списку не вдалось. */
  error: boolean;
  onRetry: () => void;
  onRole: (role: RoleFilter) => void;
  onFilter: (filter: InboxFilter) => void;
  onOpen: (item: ConversationDto) => void;
  onToggleSize: () => void;
  onClose: () => void;
}) => {
  // Без другої групи перемикача немає, тож і вибір не діє.
  const split = hasBothRoles(items);
  const shownRole = split ? role : "all";
  const group = inRole(items, shownRole);
  const visible = group.filter((item) => filter === "all" || item.phase === filter);
  const list = (
    <>
      <div className="inbox-filters" role="group" aria-label="Розмови">
        {/* Вибраний фільтр лишається видно й тоді, коли в цій групі таких розмов немає. */}
        {FILTERS.filter((entry) => entry.id === "all" || entry.id === filter || group.some((item) => item.phase === entry.id)).map((entry) => (
          <Button key={entry.id} variant="bare" aria-pressed={filter === entry.id} onClick={() => onFilter(entry.id)} className="inbox-filter">
            {entry.label}
            <span>{entry.id === "all" ? group.length : group.filter((item) => item.phase === entry.id).length}</span>
          </Button>
        ))}
      </div>
      {error && (
        <p className="dm-warn inbox-list-error" role="alert">
          Не вдалося оновити розмови.
          <Button variant="link" className="text-sm" onClick={onRetry}>
            Спробувати ще раз
          </Button>
        </p>
      )}
      {visible.length === 0 && items.length > 0 && <p className="inbox-list-note">У цьому розділі розмов немає</p>}
      <ul className="inbox-list">
        {visible.map((item) => (
          <ConversationRow
            key={item.id}
            item={item}
            active={activeId === item.id}
            onOpen={() => {
              track(EVENTS.chatOpened, { from: "inbox" });
              onOpen(item);
            }}
          />
        ))}
      </ul>
    </>
  );
  return (
    <aside className="inbox-side">
      <header className="inbox-header">
        <DialogTitle asChild>
          <h2>Повідомлення</h2>
        </DialogTitle>
        <Button
          variant="bare"
          onClick={onToggleSize}
          aria-label={size === "wide" ? "Згорнути вікно" : "Розгорнути вікно"}
          aria-pressed={size === "wide"}
          className="dr-close inbox-expand"
        >
          {size === "wide" ? <Minimize2 className="size-4" strokeWidth={2} /> : <Maximize2 className="size-4" strokeWidth={2} />}
        </Button>
        <Button variant="bare" onClick={onClose} aria-label="Закрити" className="dr-close inbox-close-list">
          <X className="size-4" strokeWidth={2.2} />
        </Button>
      </header>
      {split ? (
        <RoleTabs items={items} role={shownRole} onRole={onRole}>
          {list}
        </RoleTabs>
      ) : (
        list
      )}
    </aside>
  );
};
