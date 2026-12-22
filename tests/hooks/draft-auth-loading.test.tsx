import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthPanel } from "@/components/auth/auth-panel";
import { SheetTitle } from "@/components/ui/sheet";
import { authFlowStore, type AuthFlow } from "@/lib/auth/client";
import { loadDraft, saveDraft } from "@/lib/requests/draft";
import { draftAttemptStore } from "@/lib/requests/draft-lifecycle";

const ready = vi.hoisted(() => {
  let resolve = () => {};
  const promise = new Promise<void>((complete) => { resolve = () => complete(); });
  return { promise, resolve };
});
vi.mock("@/components/auth/auth-panel-form", async () => {
  await ready.promise;
  return { AuthPanelForm: () => <SheetTitle>Форма готова</SheetTitle> };
});

const flow = { mode: "publish", attemptId: "attempt-a" } as const;
const draft = { text: "Синтетичний запит", tags: [], files: [] };
const show = (flow: NonNullable<AuthFlow>) => render(<AuthPanel flow={flow} open onPublished={vi.fn()} />);

beforeEach(() => {
  window.localStorage.clear();
  authFlowStore.set(flow);
  draftAttemptStore.set(null);
  saveDraft(draft, true, { attemptId: "attempt-a" });
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
});
afterEach(() => cleanup());

describe("шторка входу поки вантажиться форма", () => {
  it("одразу має доступний діалог і скасовує тільки поточну спробу", () => {
    show(flow);
    expect(screen.getByRole("dialog", { name: "Вхід" })).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Відкриваємо форму входу…");
    fireEvent.click(screen.getByRole("button", { name: "Скасувати" }));
    expect(draftAttemptStore.get()).toEqual({ attemptId: "attempt-a", result: "cancelled" });
    expect(authFlowStore.get()).toBeNull();
    expect(loadDraft()?.draft).toEqual(draft);
  });

  it("застарілий fallback не закриває нову дію і не змінює її чернетку", () => {
    show(flow);
    const newFlow = { mode: "publish", attemptId: "attempt-b" } as const;
    saveDraft({ ...draft, text: "Інша спроба" }, true, { attemptId: "attempt-b" });
    authFlowStore.set(newFlow);
    fireEvent.click(screen.getByRole("button", { name: "Скасувати" }));
    expect(authFlowStore.get()).toBe(newFlow);
    expect(loadDraft()).toMatchObject({ attemptId: "attempt-b", pending: true });
    expect(draftAttemptStore.get()).toBeNull();
  });

  it("завантажує форму в той самий діалог", async () => {
    show(flow);
    const dialog = screen.getByRole("dialog", { name: "Вхід" });
    await act(async () => ready.resolve());
    await waitFor(() => expect(screen.getByRole("dialog", { name: "Форма готова" })).toBe(dialog));
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
    expect(screen.queryByRole("status")).toBeNull();
  });
});
