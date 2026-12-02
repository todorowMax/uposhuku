import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { RequestDock } from "@/components/requests/request-dock";
import type * as AuthClient from "@/lib/auth/client";
import type { PublishedRequest } from "@/lib/requests/types";

vi.mock("@/lib/deals/client", () => ({ useDeals: () => [] }));
vi.mock("@/lib/ui/media", () => ({ prefersReducedMotion: () => true }));
vi.mock("@/lib/auth/client", async (importOriginal) => ({
  ...await importOriginal<typeof AuthClient>(),
  refreshRequestCounts: vi.fn(),
}));

const request: PublishedRequest = {
  id: "request-1",
  text: "Сайт для майстерні",
  tags: [],
  files: [],
  status: "closed",
  createdAt: "2026-01-01T10:00:00Z",
  editedAt: null,
  restoreUntil: new Date(Date.now() + 60 * 60_000).toISOString(),
  closeReason: null,
  renewalDeadline: null,
};

beforeEach(() => vi.stubGlobal("matchMedia", () => ({ matches: true })));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("відкритий список показує запит і його дії один раз, а Escape повертає фокус на перемикач", () => {
  render(<RequestDock requests={[request]} active={request} />);
  const toggle = screen.getByRole("button", { name: /Мої запити/ });
  expect(screen.getAllByRole("button", { name: "Відновити" })).toHaveLength(1);
  fireEvent.click(toggle);

  const list = screen.getByRole("list", { name: "Усі мої запити" });
  expect(screen.getAllByRole("button", { name: "Новий запит" })).toHaveLength(1);
  expect(screen.getAllByRole("button", { name: /^Сайт для майстерні/ })).toHaveLength(1);
  expect(screen.getAllByRole("button", { name: "Відновити" })).toEqual([within(list).getByRole("button", { name: "Відновити" })]);
  within(list).getByRole("button", { name: /^Сайт для майстерні/ }).focus();
  fireEvent.keyDown(document.activeElement ?? document.body, { key: "Escape" });

  expect(screen.queryByRole("list", { name: "Усі мої запити" })).toBeNull();
  expect(document.activeElement).toBe(toggle);
});
