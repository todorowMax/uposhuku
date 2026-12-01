"use client";

// components/chat/inbox/inbox-panel.tsx
//
// Вхідні повідомлення: розмови, де людина замовник або виконавець. Виконавцю це єдине місце, де видно, що йому
// написали з профілю. Кнопка з'являється, коли є хоч одна розмова. На телефоні вікно на весь екран (список і
// розмова по черзі), від 768 px плаваюче вікно справа внизу. Логіка: use-ts.

import { MessageCircle } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { inboxLabel } from "@/lib/chat/unread";
import { ConversationList } from "./parts/conversation-list";
import { Thread } from "./thread";
import { useInbox } from "./use-inbox";

export const InboxPanel = () => {
  const { buttonRef, panelRef, innerRef, signedIn, items, open, setOpen, active, setActive, role, setRole, filter, setFilter, listError, retry, actionCount, markRead, size, toggleSize, close, panelOpen } = useInbox();
  const [bookmarkSlot, setBookmarkSlot] = useState<HTMLDivElement | null>(null);
  if (!signedIn || (items.length === 0 && !open)) return null;

  return (
    <>
      <Button
        ref={buttonRef}
        variant="bare"
        onClick={() => setOpen(true)}
        className="inbox-button"
        style={open ? { visibility: "hidden" } : undefined}
        aria-label={inboxLabel(items)}
      >
        <MessageCircle className="size-4" strokeWidth={1.9} />
        <span className="inbox-label">Повідомлення</span>
        {actionCount > 0 && <span className="inbox-badge">{actionCount}</span>}
      </Button>
      {open && (
        <Dialog open modal={false} onOpenChange={(next) => !next && close()}>
          <DialogContent
            ref={panelRef}
            variant="panel"
            aria-describedby={undefined}
            onInteractOutside={(event) => event.preventDefault()}
            className="inbox-panel"
            data-view={active ? "thread" : "list"}
            data-size={size}
            data-docked={panelOpen || undefined}
          >
            <div ref={setBookmarkSlot} className="chat-bookmark-slot" />
            <div ref={innerRef} className="inbox-inner inbox-split">
              <ConversationList
                items={items}
                activeId={active?.id}
                role={role}
                filter={filter}
                size={size}
                error={listError}
                onRetry={retry}
                onRole={setRole}
                onFilter={setFilter}
                onOpen={setActive}
                onToggleSize={toggleSize}
                onClose={close}
              />
              <div className="inbox-main">
                {active ? (
                  <Thread key={active.id} conversation={active} size={size} onRead={markRead} onBack={() => setActive(null)} onClose={close} onToggleSize={toggleSize} bookmarkSlot={bookmarkSlot} />
                ) : (
                  <p className="inbox-empty">Оберіть розмову зі списку</p>
                )}
              </div>
            </div>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
};
