import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SpecialistListButton } from "@/components/composer/specialist-list-button";
import { SpecialistResults } from "@/components/composer/specialist-results";
import { ProfileView } from "@/components/profile/profile-view";
import { SpecialistResultsScreen } from "@/components/composer/specialist-results-screen";
import { activeRequestStore, requestsStore, sessionStore } from "@/lib/auth/client";
import { mapModeStore } from "@/lib/feed/map-requests";
import { filterPanelOpen } from "@/lib/map/filters";
import { performerSnapshotStore, setRealPerformers } from "@/lib/map/performers";
import { setSpecialistSearchInput } from "@/lib/map/request-tags";
import { closeSpecialistList, openSpecialistList, specialistListStore } from "@/lib/map/specialist-list";
import type { Performer } from "@/lib/map/types";
import { tagLabel } from "@/lib/tags/engine";
import * as firstVisit from "@/lib/telemetry/first-visit";

const navigation = vi.hoisted(() => ({ pathname: "/", router: { push: vi.fn(), back: vi.fn() } }));
vi.mock("next/navigation", () => ({
  usePathname: () => navigation.pathname,
  useRouter: () => navigation.router,
}));

const person = (id: string, extra: Partial<Performer> = {}): Performer => ({
  id, tags: ["branding"], cityId: "kyiv", online: false, tier: 2, lat: 50, lng: 30,
  avatarIndex: 0, name: id, specialty: "Дизайн", works: [], bio: "", ...extra,
});
const load = async () => SpecialistResults;

const TestScreen = ({ loadBody = load, profile }: { loadBody?: () => Promise<typeof SpecialistResults>; profile?: Performer }) => (
  <>
    <textarea id="request" aria-label="Опис запиту" defaultValue="Логотип для кав’ярні" />
    <SpecialistListButton tags={["branding"]} hasDescription expanded />
    <SpecialistResultsScreen load={loadBody} />
    {profile && <ProfileView id={profile.id} initial={profile} />}
  </>
);

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ reviews: [], average: null })));
  setRealPerformers([
    person("Без збігу", { tags: ["wordpress"] }),
    person("Другий", { tier: 3, mapPriority: 1 }),
    person("Перший", { tier: 3, mapPriority: 2, placementTotal: 1040 }),
  ]);
});
afterEach(() => {
  vi.restoreAllMocks();
  cleanup();
  closeSpecialistList();
  filterPanelOpen.set(false);
  sessionStore.set(sessionStore.initial);
  requestsStore.set(requestsStore.initial);
  activeRequestStore.set(activeRequestStore.initial);
  mapModeStore.set("performers");
  setSpecialistSearchInput([], false);
  setRealPerformers([]);
  performerSnapshotStore.set(performerSnapshotStore.initial);
  navigation.pathname = "/";
  navigation.router.push.mockReset();
  vi.unstubAllGlobals();
});

it("реєструє відкриття списку після показу результату, коли модуль ще завантажується", async () => {
  const shown = vi.spyOn(firstVisit, "trackSearchResultsShown");
  const opened = vi.spyOn(firstVisit, "trackResultsListOpened");
  let ready!: (body: typeof SpecialistResults) => void;
  const body = new Promise<typeof SpecialistResults>((resolve) => { ready = resolve; });
  render(<TestScreen loadBody={() => body} />);
  fireEvent.click(screen.getByRole("button", { name: /Показати/ }));
  expect(opened).not.toHaveBeenCalled();
  await act(async () => ready(SpecialistResults));
  await screen.findByRole("link", { name: "Переглянути профіль: Перший" });
  expect(shown).toHaveBeenCalledWith({ count: 2, origin: "explicit", hasTags: true, presentation: "list" });
  expect(opened).toHaveBeenCalledTimes(1);
  expect(shown).toHaveBeenCalledBefore(opened);
});

it("відкриває гостьовий список, бере точний склад із карти, показує лише публічну суму й закривається по Escape", async () => {
  render(<TestScreen />);
  const trigger = screen.getByRole("button", { name: /Показати/ });
  trigger.focus();
  fireEvent.click(trigger);
  const dialog = await screen.findByRole("dialog", { name: "Спеціалісти" });
  const links = await within(dialog).findAllByRole("link");
  expect(links.map((link) => link.getAttribute("href"))).toEqual(["/p/Перший", "/p/Другий"].map((url) => encodeURI(url)));
  expect(within(dialog).getByRole("button", { name: /Розміщення: Перший/ })).toBeTruthy();
  expect(within(dialog).queryByRole("button", { name: /Розміщення: Другий/ })).toBeNull();
  expect(within(dialog).getAllByText("Просування")).toHaveLength(2);
  expect(within(dialog).queryByText("Без збігу")).toBeNull();
  expect(within(dialog).getAllByText(/Збіглися теги/)).toHaveLength(2);
  expect(trigger.getAttribute("aria-expanded")).toBe("true");
  fireEvent.keyDown(document, { key: "Escape" });
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(trigger));
});

it("не лишає другий діалог під профілем і відновлює картку та опис після повернення", async () => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query === "(prefers-reduced-motion: reduce)", addEventListener: vi.fn(), removeEventListener: vi.fn(),
  }));
  const view = render(<TestScreen />);
  const input = screen.getByRole("textbox", { name: "Опис запиту" }) as HTMLTextAreaElement;
  input.focus();
  fireEvent.click(screen.getByRole("button", { name: /Показати/ }));
  const second = await screen.findByRole("link", { name: "Переглянути профіль: Другий" });
  const body = second.closest(".ui-screen-body")!;
  body.scrollTop = 42;
  fireEvent.click(second);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(navigation.router.push).toHaveBeenCalledWith(`/p/${encodeURIComponent("Другий")}`));

  navigation.pathname = `/p/${encodeURIComponent("Другий")}`;
  view.rerender(<TestScreen profile={person("Другий")} />);
  await screen.findByRole("dialog", { name: "Другий" });
  const returnedToInput = vi.fn();
  input.addEventListener("focusin", returnedToInput);
  try {
    navigation.pathname = "/";
    view.rerender(<TestScreen />);
    const resumed = await screen.findByRole("link", { name: "Переглянути профіль: Другий" });
    await waitFor(() => expect(document.activeElement).toBe(resumed));
    expect(resumed.closest(".ui-screen-body")?.scrollTop).toBe(42);
    expect(returnedToInput).not.toHaveBeenCalled();
    expect(input.value).toBe("Логотип для кав’ярні");
  } finally {
    input.removeEventListener("focusin", returnedToInput);
  }
  act(() => mapModeStore.set("requests"));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
});

it("дає повторити завантаження модуля й повертає фокус у текст при нулі", async () => {
  const loadBody = vi.fn<typeof load>().mockRejectedValueOnce(new Error("network")).mockResolvedValueOnce(SpecialistResults);
  render(<TestScreen loadBody={loadBody} />);
  fireEvent.click(screen.getByRole("button", { name: /Показати/ }));
  expect(await screen.findByText("Не вдалося відкрити список")).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Спробувати ще раз" }));
  await screen.findAllByRole("link");
  expect(loadBody).toHaveBeenCalledTimes(2);
  act(() => setSpecialistSearchInput(["zapier"], true));
  expect(screen.getByText("За цими умовами збігів немає")).toBeTruthy();
  expect(screen.queryAllByRole("link")).toHaveLength(0);
  fireEvent.click(screen.getByRole("button", { name: "Перейти до публікації" }));
  await waitFor(() => expect(document.activeElement?.id).toBe("request"));
});

it("закриває список системною кнопкою назад і зберігає опис", async () => {
  render(<TestScreen />);
  const trigger = screen.getByRole("button", { name: /Показати/ });
  trigger.focus();
  fireEvent.click(trigger);
  await screen.findByRole("dialog");
  await waitFor(() => expect(window.history.state?.__layer).toBeTruthy());
  await act(async () => window.history.back());
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(document.activeElement).toBe(trigger));
  expect((screen.getByRole("textbox", { name: "Опис запиту" }) as HTMLTextAreaElement).value).toBe("Логотип для кав’ярні");
});


it("не витісняє активний запит списком навіть за запитом від іншої кнопки", async () => {
  sessionStore.set({ status: "user", user: { id: "customer", name: "Олена", email: "olena@example.test", via: "email" } });
  requestsStore.set([{
    id: "request-1", text: "Логотип для кав’ярні", tags: [], files: [],
    status: "open", createdAt: "2026-12-14T12:00:00Z", editedAt: null, restoreUntil: null, closeReason: null, renewalDeadline: null,
  }]);
  activeRequestStore.set("request-1");
  const loadBody = vi.fn(load);
  render(<TestScreen loadBody={loadBody} />);
  expect(screen.queryByRole("button", { name: /Показати/ })).toBeNull();
  act(() => openSpecialistList());
  await waitFor(() => expect(specialistListStore.get().status).toBe("closed"));
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(loadBody).not.toHaveBeenCalled();
});


it("показує українські назви тегів з першого кадру карток", () => {
  setSpecialistSearchInput(["branding"], true);
  render(<SpecialistResults restore={{ id: null, top: 0 }} onOpenProfile={vi.fn()} onClose={vi.fn()} onFilters={vi.fn()} />);
  expect(screen.getAllByText(tagLabel("branding"), { exact: true })).toHaveLength(2);
  expect(screen.queryAllByText("branding", { exact: true })).toHaveLength(0);
});
