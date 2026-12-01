import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ConversationList } from "@/components/chat/inbox/parts/conversation-list";
import type { InboxFilter } from "@/components/chat/inbox/use-inbox";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import type { RoleFilter } from "@/lib/chat/role-groups";
import type { ConversationDto } from "@/lib/chat/types";

vi.mock("@/lib/telemetry/track", () => ({ EVENTS: { chatOpened: "chat_opened" }, track: vi.fn() }));

const item = (id: string, role: ConversationDto["role"], over: Partial<ConversationDto> = {}): ConversationDto => ({
  id,
  performerId: `me-${id}`,
  role,
  other: { name: `Людина ${id}` },
  lastMessage: null,
  lastHumanMessage: null,
  talked: false,
  unread: 0,
  unreadDeal: false,
  phase: "chat",
  updatedAt: new Date(0).toISOString(),
  ...over,
});

// Двоє виконавців (один із завершеною угодою) і двоє замовників: непрочитане в одного, угода чекає в другого.
const BOTH = [
  item("a", "customer"),
  item("b", "customer", { phase: "done" }),
  item("c", "performer", { unread: 2 }),
  item("d", "performer", { phase: "deal", deal: { label: "Пропонує угоду", needsMe: true } }),
];

const Harness = ({ items }: { items: ConversationDto[] }) => {
  const [role, setRole] = useState<RoleFilter>("all");
  const [filter, setFilter] = useState<InboxFilter>("all");
  return (
    <Dialog open modal={false}>
      <DialogContent variant="panel" aria-describedby={undefined}>
        <ConversationList items={items} activeId={undefined} role={role} filter={filter} size="compact" error={false} onRetry={vi.fn()} onRole={setRole} onFilter={setFilter} onOpen={vi.fn()} onToggleSize={vi.fn()} onClose={vi.fn()} />
      </DialogContent>
    </Dialog>
  );
};

const names = () => screen.queryAllByText(/^Людина /).map((node) => node.textContent);
const tab = (name: RegExp) => screen.getByRole("tab", { name });
// Radix перемикає вкладку на натискання кнопки миші, а не на click.
const select = (name: RegExp) => fireEvent.mouseDown(tab(name), { button: 0 });
const filters = () => within(screen.getByRole("group", { name: "Розмови" })).getAllByRole("button").map((button) => button.textContent);

afterEach(cleanup);

describe("список розмов: перемикач ролей", () => {
  it("«Виконавці» це розмови, де я замовник, «Замовники» де я виконавець; фільтри рахують усередині групи", () => {
    render(<Harness items={BOTH} />);
    expect(names()).toHaveLength(4);
    expect(filters()).toEqual(["Усі4", "Чати2", "Угоди1", "Завершені1"]);

    select(/^Виконавці/);
    expect(names()).toEqual(["Людина a", "Людина b"]);
    expect(filters()).toEqual(["Усі2", "Чати1", "Завершені1"]);

    select(/^Замовники/);
    expect(names()).toEqual(["Людина c", "Людина d"]);
    expect(filters()).toEqual(["Усі2", "Чати1", "Угоди1"]);
  });

  it("вибраний фільтр без розмов у групі лишається видно, з поясненням", () => {
    render(<Harness items={BOTH} />);
    fireEvent.click(screen.getByRole("button", { name: /^Завершені/ }));
    select(/^Замовники/);
    expect(screen.getByRole("button", { name: /^Завершені/ }).getAttribute("aria-pressed")).toBe("true");
    expect(filters()).toContain("Завершені0");
    expect(screen.getByText("У цьому розділі розмов немає")).toBeTruthy();
  });

  it("позначка на вкладці ролі: число розмов із непрочитаним чи угодою, що чекає, і назва словами", () => {
    render(<Harness items={BOTH} />);
    expect(tab(/^Замовники/).textContent).toBe("Замовники2: 1 непрочитана, 1 розмова чекає вашої дії");
    expect(tab(/^Виконавці/).textContent).toBe("Виконавці");
    expect(tab(/^Усі/).textContent).toBe("Усі");
  });

  it("переписки лише одного виду: перемикача немає, фільтри як раніше", () => {
    render(<Harness items={BOTH.slice(0, 2)} />);
    expect(screen.queryByRole("tablist")).toBeNull();
    expect(names()).toHaveLength(2);
    expect(filters()).toEqual(["Усі2", "Чати1", "Завершені1"]);
  });

  it("друга група зникла: вибір ролі не ховає решту", () => {
    const view = render(<Harness items={BOTH} />);
    select(/^Замовники/);
    view.rerender(<Harness items={BOTH.slice(0, 2)} />);
    expect(names()).toEqual(["Людина a", "Людина b"]);
  });
});
