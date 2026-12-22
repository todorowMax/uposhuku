import { act, cleanup, screen } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import { RequestComposer } from "@/components/composer/request-composer";
import { authFlowStore, sessionStore, composingStore } from "@/lib/auth/client";
import { draftLinkStore } from "@/lib/requests/draft-link-client";
import { draftAttemptStore, draftPublicationStore } from "@/lib/requests/draft-lifecycle";
import type { RequestDraft } from "@/lib/requests/types";

export const TestRequestComposer = () => <RequestComposer />;

vi.mock("@/components/composer/attachments", () => ({ Attachments: () => null }));
vi.mock("@/components/composer/file-picker-button", () => ({
  FilePickerButton: ({ onPick }: { onPick: (event: React.ChangeEvent<HTMLInputElement>) => void }) =>
    <input aria-label="Додати файл" type="file" onChange={onPick} />,
}));
vi.mock("@/lib/requests/files-client", () => ({
  uploadRequestFile: () => new Promise(() => {}),
  discardRequestFile: vi.fn(),
}));
vi.mock("@/components/composer/request-tag-row", () => ({ RequestTagRow: () => null }));
vi.mock("@/components/composer/specialist-filters", () => ({ SpecialistFilters: () => null }));
vi.mock("@/components/first-steps/lazy-first-steps", () => ({ FirstSteps: () => null }));
vi.mock("@/components/map/use-first-steps-availability", () => ({ useFirstStepsAvailability: () => false }));
vi.mock("@/components/auth/auth-panel", () => ({ AuthPanel: () => null }));
vi.mock("@/components/requests/request-dock", () => ({ RequestDock: () => null }));
vi.mock("@/components/requests/restore-notice", () => ({ RestoreNotice: () => null }));
vi.mock("@/lib/requests/side-panel", () => ({ useSidePanelOpen: () => false, useSidePanelWide: () => false }));
vi.mock("@/components/composer/request-params", () => ({
  EMPTY_PARAMS: { budget: null, deadline: null, deadlineDate: null, cityId: null, remote: false, channel: true },
  RequestParams: ({ value, onChange }: { value: { budget: number | null }; onChange: (value: object) => void }) =>
    <button type="button" onClick={() => onChange({ ...value, budget: 1200 })}>Бюджет {value.budget}</button>,
}));

export const requestField = () => screen.getByLabelText<HTMLTextAreaElement>("Що потрібно створити?");
export const SOURCE_ID = "rdl_0000000000000001";
export const openIncoming = (draft: RequestDraft, sourceId = SOURCE_ID) =>
  act(async () => { draftLinkStore.set({ kind: "incoming", draft, sourceId }); });

export const draft = { text: "Манікюр у Києві", tags: [{ id: "beauty", label: "Краса" }], files: [], budget: null, deadline: null, deadlineDate: null, cityId: "kyiv", channelOptIn: false };
beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  window.history.replaceState(null, "", "/draft-request?auth=google");
  authFlowStore.set(null);
  sessionStore.set({ status: "guest" });
  composingStore.set(false);
  draftLinkStore.set({ kind: "idle" });
  draftAttemptStore.set(null);
  draftPublicationStore.set(null);
  vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers(); vi.restoreAllMocks(); });
