import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThreadStatus } from "@/components/chat/inbox/parts/thread-status";
import type { ConversationDto } from "@/lib/chat/types";

const openProfile = vi.hoisted(() => vi.fn());
vi.mock("@/lib/profile/navigation", () => ({ useOpenProfile: () => openProfile }));

const conversation = (over: Partial<ConversationDto>): ConversationDto => ({ role: "performer", other: { name: "Ірина" }, ...over }) as ConversationDto;
const also = conversation({ other: { name: "Ірина", alsoPerformer: { id: "me-u1", specialty: "UI/UX Designer" } } });

beforeEach(() => openProfile.mockReset());
afterEach(cleanup);

describe("шапка розмови: роль співрозмовника", () => {
  it("«замовник · також <спеціальність>» веде на профіль і відкриває його вікном", () => {
    const view = render(<ThreadStatus conversation={also} typing={false} />);
    expect(view.container.textContent).toBe("замовник · також UI/UX Designer, відкрити профіль");
    const link = screen.getByRole("link", { name: /також UI\/UX Designer/ });
    expect(link.getAttribute("href")).toBe("/p/me-u1");
    expect(fireEvent.click(link)).toBe(false);
    expect(openProfile).toHaveBeenCalledWith("me-u1");
  });

  it("клік з модифікатором лишається браузеру", () => {
    render(<ThreadStatus conversation={also} typing={false} />);
    // jsdom не вміє переходити за посиланням, тож гасимо перехід після обробника компонента.
    const stop = (event: Event) => event.preventDefault();
    window.addEventListener("click", stop);
    fireEvent.click(screen.getByRole("link"), { metaKey: true });
    window.removeEventListener("click", stop);
    expect(openProfile).not.toHaveBeenCalled();
  });

  it("поки друкує, посилання немає; без профілю лише роль", () => {
    const view = render(<ThreadStatus conversation={also} typing />);
    expect(view.container.textContent).toBe("друкує…");
    view.rerender(<ThreadStatus conversation={conversation({})} typing={false} />);
    expect(view.container.textContent).toBe("замовник");
    expect(screen.queryByRole("link")).toBeNull();
  });
});
