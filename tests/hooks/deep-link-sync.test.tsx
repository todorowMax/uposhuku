import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DeepLinkSync } from "@/components/map/deep-link-sync";
import { authFlowStore, composingStore, requestsStore, sessionStore } from "@/lib/auth/client";
import { mapModeStore } from "@/lib/feed/map-requests";
import { profileEditorStore, profileStore } from "@/lib/profile/client";
import { emptyProfile } from "@/lib/profile/types";
import { feedCollapsedStore } from "@/lib/requests/side-panel";

vi.mock("@/components/account/notification-settings", () => ({ notificationSettingsStore: { set: vi.fn() } }));
vi.mock("@/components/chat/inbox/inbox-store", () => ({ inboxOpenStore: { set: vi.fn() } }));
vi.mock("@/lib/map/performer-link", () => ({ startProposeWork: vi.fn() }));

const user = { id: "u1", name: null, email: "test@example.com", via: "email" } as const;

beforeEach(() => {
  authFlowStore.set(null);
  composingStore.set(false);
  requestsStore.set(null);
  sessionStore.set({ status: "loading" });
  profileStore.set({ status: "loading" });
  profileEditorStore.set(false);
  mapModeStore.set("performers");
  feedCollapsedStore.set(true);
});

afterEach(() => {
  cleanup();
  window.history.replaceState(null, "", "/");
  window.localStorage.clear();
});

describe("роль із вхідної сторінки", () => {
  it("показує гостю поле запиту, зберігаючи інші частини адреси й запис історії", () => {
    window.history.replaceState({ navigation: 1 }, "", "/?utm_source=threads&open=compose#request");
    const historyLength = window.history.length;
    render(<DeepLinkSync />);

    act(() => sessionStore.set({ status: "guest" }));

    expect(authFlowStore.get()).toBeNull();
    expect(composingStore.get()).toBe(true);
    expect(window.location.search).toBe("?utm_source=threads");
    expect(window.location.hash).toBe("#request");
    expect(window.history.state).toEqual({ navigation: 1 });
    expect(window.history.length).toBe(historyLength);
  });

  it("показує поле нового запиту для того, хто вже увійшов", () => {
    sessionStore.set({ status: "user", user });
    window.history.replaceState(null, "", "/?open=compose");
    render(<DeepLinkSync />);

    expect(composingStore.get()).toBe(true);
    expect(authFlowStore.get()).toBeNull();
  });

  it("просить гостя увійти й після входу відкриває редактор, коли профіль завантажився", () => {
    sessionStore.set({ status: "guest" });
    window.history.replaceState(null, "", "/?open=work");
    render(<DeepLinkSync />);
    expect(authFlowStore.get()).toEqual({ mode: "login", next: "/?open=work" });

    act(() => {
      sessionStore.set({ status: "user", user });
      authFlowStore.set(null);
    });
    expect(profileEditorStore.get()).toBe(false);
    expect(feedCollapsedStore.get()).toBe(true);

    act(() => profileStore.set({ status: "ready", profile: emptyProfile() }));
    expect(profileEditorStore.get()).toBe(true);
    expect(feedCollapsedStore.get()).toBe(true);
  });

  it("відкриває стрічку виконавцю з опублікованим профілем", () => {
    sessionStore.set({ status: "user", user });
    profileStore.set({ status: "ready", profile: { ...emptyProfile(), published: true } });
    window.history.replaceState(null, "", "/?open=work");
    render(<DeepLinkSync />);

    expect(profileEditorStore.get()).toBe(false);
    expect(mapModeStore.get()).toBe("requests");
    expect(feedCollapsedStore.get()).toBe(false);
  });
});

describe("«Редагувати профіль» з власної сторінки", () => {
  it("відкриває редактор і прибирає параметр з адреси", () => {
    sessionStore.set({ status: "user", user });
    window.history.replaceState(null, "", "/?open=edit-profile");
    render(<DeepLinkSync />);

    expect(profileEditorStore.get()).toBe(true);
    expect(window.location.search).toBe("");
  });

  it("гостя спершу веде у вхід із поверненням на те саме посилання", () => {
    window.history.replaceState(null, "", "/?open=edit-profile");
    render(<DeepLinkSync />);
    act(() => sessionStore.set({ status: "guest" }));

    expect(authFlowStore.get()).toEqual({ mode: "login", next: "/?open=edit-profile" });
    expect(profileEditorStore.get()).toBe(false);
  });
});
