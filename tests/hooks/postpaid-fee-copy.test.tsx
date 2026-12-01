import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DealComposer, type DealComposerTypes } from "@/components/deals/deal-composer/deal-composer";
import { DealComposerScreen } from "@/components/deals/deal-composer/deal-composer-screen";
import { useDealComposer } from "@/components/deals/deal-composer/use-deal-composer";
import { ProposalNotice } from "@/components/deals/deal-screen/parts/proposal-notice";
import type { DealScreenState } from "@/components/deals/deal-screen/use-deal-screen";
import { TermsForm, type TermsFormTypes } from "@/components/deals/terms-form/terms-form";
import { TermsScreen } from "@/components/deals/terms-form/terms-screen";
import { useTermsForm } from "@/components/deals/terms-form/use-terms-form";
import DirectWalletPayPanel from "@/components/wallet/direct-wallet-pay-panel";
import type { PublicCryptoConfig } from "@/lib/crypto/config";
import type { Deal } from "@/lib/deals/types";
import type { OfferResponse } from "@/lib/requests/types";

// Комісія за фактом на екранах угоди: де вона є, ніде немає «без комісії», а замовник бачить ставку й суму;
// без неї тексти ті самі, що й були.

const fees = vi.hoisted(() => ({ status: "off" as "loading" | "error" | "on" | "off", retry: vi.fn() }));
vi.mock("@/lib/fees/client", () => ({ useFeeStatus: () => ({ status: fees.status, retry: fees.retry }) }));
const api = vi.hoisted(() => ({ proposeDeal: vi.fn(async () => ({})), proposeTerms: vi.fn(async () => ({})) }));
vi.mock("@/lib/deals/client", () => ({ proposeDeal: api.proposeDeal, proposeTerms: api.proposeTerms }));
vi.mock("@/lib/deals/use-safe-deal", () => ({ useSafeDealOptions: () => ({ ready: true, safeEnabled: false, fop: false, methods: null }) }));
vi.mock("@/components/wallet/use-crypto-config", () => ({ useEscrowAvailable: () => false }));
vi.mock("@/components/wallet/use-wallet-connection", () => ({ useWalletConnection: () => ({}) }));
vi.mock("@/components/wallet/use-direct-wallet-pay", () => ({ useDirectWalletPay: () => ({ ready: true, amount: "", setAmount: vi.fn(), verified: false, setVerified: vi.fn(), canPay: false, pay: vi.fn(), working: false, status: null, error: null, hash: null, phase: "idle", recheck: vi.fn() }) }));
vi.mock("@/components/wallet/wallet-connect-box", () => ({ WalletConnectBox: () => null }));
vi.mock("@/components/wallet/wallet-shell", () => ({ WalletShell: ({ children }: { children: React.ReactNode }) => children }));

beforeEach(() => {
  fees.status = "off";
  api.proposeDeal.mockClear();
  api.proposeTerms.mockClear();
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const page = () => (document.body.textContent ?? "").replace(/\s+/g, " ");
/** Intl ставить у сумах нерозривні пробіли: `page` зводить їх до звичайних. */
const FEE_ROW = /Комісія платформи 5%\?1 100 ₴/;

const formBase = {
  ready: true,
  safeEnabled: false,
  fop: false,
  methods: undefined,
  escrowAvailable: false,
  method: "direct" as const,
  setMethod: vi.fn(),
  amount: "22000",
  setAmount: vi.fn(),
  days: "10",
  setDays: vi.fn(),
  custom: null,
  setCustom: vi.fn(),
  criteria: "",
  setCriteria: vi.fn(),
  busy: false,
  error: null,
  amountNumber: 22_000,
  daysNumber: 10,
  stages: [{ title: "Робота", amount: 22_000, days: 10 }],
  total: 22_000,
  fee: 0,
  payTotal: 0,
  problem: null,
  submit: vi.fn(),
};

const known = { feeCheck: null, retryFee: vi.fn() };

const composer = (postpaidFee: boolean, over: Partial<DealComposerTypes.Value> = {}) => {
  const form: DealComposerTypes.Value = { ...formBase, ...known, postpaidFee, freeClaim: !postpaidFee, agree: false, setAgree: vi.fn(), ...over };
  return render(<DealComposer form={form} offer={{ price: 22_000, days: 10 }} />);
};

const terms = (postpaidFee: boolean, freeClaim: boolean, over: Partial<TermsFormTypes.Value> = {}) => {
  const form: TermsFormTypes.Value = { ...formBase, ...known, postpaidFee, freeClaim, title: "Лендинг", setTitle: vi.fn(), description: "", setDescription: vi.fn(), ...over };
  return render(<TermsForm form={form} />);
};

describe("форма умов за відгуком (замовник)", () => {
  it("без комісії тексти попередні, з комісією видно ставку й суму і жодного «без комісії»", () => {
    composer(false);
    expect(page()).toContain("Без комісії, переказ на рахунок виконавця");
    expect(page()).toContain("Оплата прямим переказом виконавцю: без комісії платформи й без її гарантії, у спорі гроші ми не повертаємо.");
    expect(page()).toContain("Комісія платформинемає");
    cleanup();
    composer(true);
    expect(page()).toMatch(FEE_ROW);
    expect(page()).not.toMatch(/без комісії/i);
    expect(page()).toContain("Комісія платформи нараховується на ваш рахунок.");
  });
});

describe("форма умов у розмові", () => {
  it("замовник з комісією: ставка й сума, жодного «без комісії»", () => {
    terms(true, false);
    expect(page()).toMatch(FEE_ROW);
    expect(page()).not.toMatch(/без комісії/i);
    expect(page()).toContain("Комісія платформи нараховується на ваш рахунок.");
  });

  it("виконавець: з увімкненою комісією не обіцяємо «без комісії», без неї тексти попередні", () => {
    terms(false, true);
    expect(page()).toContain("Без комісії, одним платежем або за етапами. Без гарантії платформи.");
    expect(page()).toContain("Оплата прямим переказом, одним платежем або за етапами: без комісії платформи й без її гарантії.");
    cleanup();
    terms(false, false);
    expect(page()).not.toMatch(/комісі/i);
    expect(page()).toContain("Оплата прямим переказом, одним платежем або за етапами: без гарантії платформи.");
  });

  it("хук: рядок комісії лише замовнику, «без комісії» нікому з увімкненою комісією", () => {
    const hook = (role: "customer" | "performer") => renderHook(() => useTermsForm({ id: "c1", performerId: "me-p", role }, vi.fn())).result.current;
    expect(hook("performer")).toMatchObject({ postpaidFee: false, freeClaim: true });
    fees.status = "on";
    expect(hook("performer")).toMatchObject({ postpaidFee: false, freeClaim: false });
    expect(hook("customer")).toMatchObject({ postpaidFee: true, freeClaim: false });
  });
});

describe("форми умов, поки комісія невідома", () => {
  it.each(["loading", "error"] as const)("замовник (%s): жодного «немає» чи «без комісії», у рядку комісії стан", (state) => {
    for (const show of [() => composer(false, { freeClaim: false, feeCheck: state }), () => terms(false, false, { feeCheck: state })]) {
      show();
      expect(page()).not.toMatch(/без комісії|немає/i);
      expect(page()).toContain(state === "loading" ? "Комісія платформиПеревіряємо" : "Комісія платформиНе вдалося перевірити");
      expect(Boolean(screen.queryByRole("button", { name: "Спробувати ще" }))).toBe(state === "error");
      cleanup();
    }
  });

  it("«Спробувати ще» перепитує", () => {
    const retryFee = vi.fn();
    composer(false, { freeClaim: false, feeCheck: "error", retryFee });
    fireEvent.click(screen.getByRole("button", { name: "Спробувати ще" }));
    expect(retryFee).toHaveBeenCalledTimes(1);
  });

  const draft = { requestId: "r1", id: "resp1", performerId: "me-p", name: "Юлія", avatarIndex: 1, specialty: "Дизайнерка", price: 22_000, days: 10 } as OfferResponse;
  const composerHook = () => renderHook(() => useDealComposer(draft, vi.fn()));
  const termsHook = (role: "customer" | "performer") => renderHook(() => useTermsForm({ id: "c1", performerId: "me-p", role }, vi.fn()));

  it.each(["loading", "error"] as const)("замовник (%s) пряму угоду надіслати не може, безпечній і ескроу це не заважає", async (state) => {
    fees.status = state;
    for (const hook of [composerHook(), termsHook("customer")]) {
      expect(hook.result.current).toMatchObject({ method: "direct", feeCheck: state, postpaidFee: false, freeClaim: false });
      if ("setTitle" in hook.result.current) act(() => (hook.result.current as TermsFormTypes.Value).setTitle("Лендинг"));
      act(() => hook.result.current.setAmount("22000"));
      act(() => hook.result.current.setDays("10"));
      await act(() => hook.result.current.submit());
      expect(api.proposeDeal).not.toHaveBeenCalled();
      expect(api.proposeTerms).not.toHaveBeenCalled();
      act(() => hook.result.current.setMethod("escrow"));
      expect(hook.result.current.feeCheck).toBeNull();
    }
  });

  it("комісія відома: пропозиція надсилається", async () => {
    fees.status = "on";
    const hook = composerHook();
    await act(() => hook.result.current.submit());
    expect(api.proposeDeal).toHaveBeenCalledTimes(1);
  });

  it("виконавця невідома комісія не спиняє, але «без комісії» йому не обіцяємо", async () => {
    fees.status = "error";
    const hook = termsHook("performer");
    expect(hook.result.current).toMatchObject({ feeCheck: null, freeClaim: false, postpaidFee: false });
    act(() => hook.result.current.setTitle("Лендинг"));
    act(() => hook.result.current.setAmount("22000"));
    act(() => hook.result.current.setDays("10"));
    await act(() => hook.result.current.submit());
    expect(api.proposeTerms).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["за відгуком", () => <DealComposerScreen open response={draft} onOpenChange={vi.fn()} onDone={vi.fn()} />, "Зафіксувати умови"],
    ["у розмові", () => <TermsScreen open conversation={{ id: "c1", performerId: "me-p", role: "customer" }} onOpenChange={vi.fn()} onDone={vi.fn()} />, "Надіслати умови"],
  ])("кнопка форми %s вимкнена, поки комісія невідома", (_name, element, label) => {
    fees.status = "loading";
    render(element());
    if (label === "Надіслати умови") {
      fireEvent.change(screen.getByLabelText(/Сума/), { target: { value: "22000" } });
      fireEvent.change(screen.getByLabelText(/Термін/), { target: { value: "10" } });
    }
    if (label === "Зафіксувати умови") fireEvent.click(screen.getByRole("checkbox"));
    expect((screen.getByRole("button", { name: label }) as HTMLButtonElement).disabled).toBe(true);
  });
});

const deal = (over: Partial<Deal> = {}): Deal => ({
  id: "deal-fee",
  requestId: "r1",
  responseId: "resp1",
  performer: { id: "me-p", name: "Юлія", avatarIndex: 1, specialty: "Дизайнерка", fop: false },
  method: "direct",
  status: "proposed",
  proposedBy: "performer",
  stages: [{ id: "s1", title: "Робота", amount: 22_000, days: 10, status: "pending" }],
  createdAt: new Date(0).toISOString(),
  number: "#FEE1",
  ...over,
});

const notice = (value: Deal, role: "customer" | "performer") =>
  render(<ProposalNotice deal={value} role={role} screen={{ busy: null } as unknown as DealScreenState.Value} />);

describe("пропозиція, яка чекає на відповідь", () => {
  it("замовник до прийняття бачить ставку й суму, записані в угоді; без комісії в угоді рядка немає", () => {
    notice(deal(), "customer");
    expect(page()).not.toMatch(/комісі/i);
    cleanup();
    // Ставка 3% навмисно не з константи: діє записана в угоді.
    notice(deal({ fee: { rateBp: 300 } }), "customer");
    expect(page()).toMatch(/Комісія платформи 3%\?660 ₴/);
    expect(screen.getByRole("button", { name: "Про комісію платформи" })).toBeTruthy();
  });

  it("виконавець: платить замовник і сума не зменшується; угода без комісії з попереднім текстом", () => {
    notice(deal({ proposedBy: "customer" }), "performer");
    expect(page()).toContain("Замовник переказує гроші вам напряму, без комісії платформи й без її гарантії.");
    cleanup();
    notice(deal({ proposedBy: "customer", fee: { rateBp: 500 } }), "performer");
    expect(page()).not.toMatch(/без комісії/i);
    expect(page()).toContain("Комісію платформи платить замовник, ваша сума не зменшується.");
    expect(page()).toContain("Ви отримаєте22 000 ₴");
  });
});

describe("оплата USDT з гаманця без контракту сервісу", () => {
  it("угода без комісії з попереднім текстом, з комісією вона окремо на рахунку", () => {
    const panel = (hasFee: boolean) =>
      render(<DirectWalletPayPanel dealId="d1" stageId="s1" recipient="0x1111111111111111111111111111111111111111" config={{ chainId: 1 } as PublicCryptoConfig} hasFee={hasFee} onPaid={vi.fn()} />);
    panel(false);
    expect(page()).toContain("Платіж іде прямим переказом токена виконавцю, без комісії.");
    cleanup();
    panel(true);
    expect(page()).not.toMatch(/без комісії/i);
    expect(page()).toContain("Комісія платформи в нього не входить: її нараховуємо окремо на ваш рахунок.");
  });
});
