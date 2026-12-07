"use client";

// components/auth/use-auth-panel.ts
//
// Логіка входу й публікації запиту: пошта, код, Google, повторний лист, публікація чернетки після входу.
// Перенесено з компонента без змін поведінки; розмітка в `auth-panel.tsx` і `parts/`.

import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from "react";
import { gsap } from "gsap";
import type { AuthPanelScreenTypes } from "./auth-panel";
import { useTermsConsent } from "@/components/auth/use-terms-consent";
import { useTurnstile } from "@/components/auth/use-turnstile";
import { askPhone } from "@/lib/phone/client";
import { FEE_OVERDUE_CODE } from "@/lib/fees/codes";
import { PHONE_REQUIRED_CODE } from "@/lib/phone/codes";
import { ApiError, addPublishedRequest, authFlowStore, publishRequest, requestsStore, sessionStore, startEmail, verifyEmail } from "@/lib/auth/client";
import { openMyProfile } from "@/lib/profile/my-profile";
import { clearDraft, loadDraft, sameDraftRevision, type StoredDraft } from "@/lib/requests/draft";
import { finishDraftAttempt, publishDraftAttempt } from "@/lib/requests/draft-lifecycle";
import type { PublishedRequest } from "@/lib/requests/types";
import { useStore } from "@/lib/store";
import { EVENTS, track } from "@/lib/telemetry/track";
import { trackDraftStage } from "@/lib/telemetry/track-draft-stage";

export namespace AuthPanelTypes {
  export type Step = "email" | "code" | "publishing" | "failed";
}

/** Повторний лист — не частіше разу на хвилину, як домовились у плані. */
const RESEND_SECONDS = 60;
const emptyCode = (length = 6) => Array.from({ length }, () => "");

/**
 * Публікація після підтвердження телефона, коли вікно входу вже закрите. Не вдалось (номер не підтвердили чи сервер
 * відмовив): чернетка лишається в полі запиту, людина опублікує її сама.
 */
const publishAfterPhone = async (saved: StoredDraft, finish: (request: PublishedRequest) => void) => {
  const attemptId = saved.attemptId ?? null;
  if (!(await askPhone())) { finishDraftAttempt("cancelled", attemptId); return; }
  try {
    if (!sameDraftRevision(saved, loadDraft())) return;
    finish(await publishDraftAttempt(saved.draft, attemptId, publishRequest));
  } catch {
    finishDraftAttempt("failed", attemptId);
    // Чернетка не стерта: поле запиту покаже її знову.
  }
};

export const useAuthPanel = (onPublished: (request: PublishedRequest) => void, intent?: AuthPanelScreenTypes.Intent) => {
  const activeFlow = useStore(authFlowStore);
  const [flow] = useState(() => intent ? intent.flow : activeFlow);
  const session = useStore(sessionStore);
  const mode = flow?.mode ?? "login";
  const [step, setStep] = useState<AuthPanelTypes.Step>("email");
  const [email, setEmail] = useState("");
  const [digits, setDigits] = useState(() => emptyCode());
  const [hint, setHint] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mock, setMock] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const terms = useTermsConsent();
  const captcha = useTurnstile();
  const [savedDraft] = useState(() => intent ? intent.savedDraft : mode === "publish" ? loadDraft() : null);
  const attemptId = savedDraft?.attemptId ?? null;
  const ownsDraft = () => sameDraftRevision(savedDraft, loadDraft());
  const bodyRef = useRef<HTMLDivElement>(null);
  const codeRef = useRef<{ focus: () => void }>(null);
  const startedRef = useRef(false);

  // З чого почали: запит (publish), кнопка «Увійти» (login) чи «Я виконавець» (performer).
  useEffect(() => {
    track(EVENTS.authStarted, { from: mode === "publish" ? "request" : mode === "performer" ? "performer" : "account" });
  }, [mode]);

  useEffect(() => {
    if (mode === "publish" && session.status === "guest") {
      trackDraftStage(EVENTS.draftLinkAuthRequired, savedDraft?.sourceId);
    }
  }, [mode, session.status, savedDraft?.sourceId]);


  const finishPublish = (request: PublishedRequest) => {
    const current = ownsDraft();
    if (current) finishDraftAttempt("published", attemptId);
    if (savedDraft) clearDraft(savedDraft);
    if (!current) {
      requestsStore.set([request, ...(requestsStore.get() ?? []).filter((item) => item.id !== request.id)]);
      return;
    }
    onPublished(request);
    addPublishedRequest(request);
  };

  const publish = async () => {
    if (!savedDraft?.pending || authFlowStore.get() !== flow || !ownsDraft()) {
      setError("Чернетка запиту загубилась. Напишіть його ще раз.");
      setStep("failed");
      return;
    }
    setStep("publishing");
    setError(null);
    try {
      const published = await publishDraftAttempt(savedDraft.draft, attemptId, publishRequest);
      finishPublish(published);
      if (authFlowStore.get() === flow) authFlowStore.set(null);
    } catch (reason) {
      if (!ownsDraft()) {
        if (authFlowStore.get() === flow) authFlowStore.set(null);
        return;
      }
      if (reason instanceof ApiError && reason.code === PHONE_REQUIRED_CODE) {
        // Шторка над шторкою заборонена (DESIGN.md, «Шари»): вхід закриваємо, чернетка лишається збереженою,
        // і після підтвердження телефона запит публікується вже без вікна входу.
        authFlowStore.set(null);
        void publishAfterPhone(savedDraft, finishPublish);
        return;
      }
      // Так само з боргом: шторку оплати вже відкрив розбір помилки, чернетка лишається в полі запиту.
      if (reason instanceof ApiError && reason.code === FEE_OVERDUE_CODE) {
        finishDraftAttempt("failed", attemptId);
        authFlowStore.set(null);
        return;
      }
      // Keep the attempt while the failed panel offers its own retry. Closing it signals cancellation.
      setError(reason instanceof ApiError ? reason.message : "Не вдалося опублікувати запит.");
      setStep("failed");
    }
  };

  // Хто вже увійшов, одразу публікує; просто «Увійти» для нього не має сенсу.
  useEffect(() => {
    if (startedRef.current || session.status === "loading") return;
    startedRef.current = true;
    if (session.status !== "user") return;
    // Публікація (вона міняє стан) стартує поза тілом ефекту.
    if (mode === "publish") queueMicrotask(() => void publish());
    else {
      authFlowStore.set(null);
      if (mode === "performer") openMyProfile();
    }
  }, [session.status]);

  // Кроки змінюються з легким зсувом.
  useLayoutEffect(() => {
    if (!bodyRef.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const tween = gsap.fromTo(bodyRef.current, { opacity: 0, y: 6 }, { opacity: 1, y: 0, duration: 0.22, ease: "power2.out" });
    return () => {
      tween.kill();
    };
  }, [step]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  const sendCode = async (event?: FormEvent) => {
    event?.preventDefault();
    if (!terms.confirm() || captcha.pending) return;
    setBusy(true);
    setError(null);
    try {
      const result = await startEmail(email, captcha.token);
      setMock(result.mock);
      setHint(result.hint ?? null);
      setDigits(emptyCode(result.codeLength));
      setCooldown(RESEND_SECONDS);
      setStep("code");
      track(EVENTS.authCodeSent);
      window.setTimeout(() => codeRef.current?.focus(), 60);
    } catch (reason) {
      track(EVENTS.authFailed, { method: "email", reason: "send" });
      trackDraftStage(EVENTS.draftLinkAuthFailed, savedDraft?.sourceId, "email_send");
      setError(reason instanceof ApiError ? reason.message : "Не вдалося надіслати код.");
    } finally {
      // Токен одноразовий: і після успіху, і після відмови потрібен новий (повторний лист, інша пошта).
      captcha.reset();
      setBusy(false);
    }
  };

  const verify = async (code: string) => {
    setBusy(true);
    setError(null);
    try {
      await verifyEmail(email, code, terms.agreed);
      if (mode === "publish") await publish();
      else {
        authFlowStore.set(null);
        if (mode === "performer") openMyProfile();
      }
    } catch (reason) {
      track(EVENTS.authFailed, { method: "email", reason: "code" });
      trackDraftStage(EVENTS.draftLinkAuthFailed, savedDraft?.sourceId, "email_code");
      setError(reason instanceof ApiError ? reason.message : "Не вдалося перевірити код.");
      setDigits(emptyCode(digits.length));
      // Поки йшла перевірка, комірки були вимкнені: фокус у першу комірку ставимо, коли вони знову живі.
      window.setTimeout(() => codeRef.current?.focus(), 60);
      const group = bodyRef.current?.querySelector(".code-input");
      if (group) gsap.fromTo(group, { x: -8 }, { x: 0, duration: 0.5, ease: "elastic.out(1, 0.3)" });
    } finally {
      setBusy(false);
    }
  };

  const onDigits = (next: string[]) => {
    setDigits(next);
    if (error) setError(null);
    // Усі шість цифр — перевіряємо одразу, без окремої кнопки.
    if (next.every(Boolean) && !busy) void verify(next.join(""));
  };

  const changeEmail = (value: string) => {
    setEmail(value);
    setError(null);
  };

  const googleNext = mode === "publish" ? "/?auth=google" : mode === "performer" ? "/?auth=performer" : (flow?.next ?? "/");
  const googleHref = `/api/auth/google?next=${encodeURIComponent(googleNext)}&accepted=1`;
  const title =
    step === "code"
      ? mock
        ? "Код доступу"
        : "Код з листа"
      : step === "publishing"
        ? "Публікуємо запит"
        : step === "failed"
          ? "Не вдалося опублікувати"
          : mode === "publish"
            ? "Увійдіть, щоб знайти виконавця"
            : mode === "performer"
              ? "Профіль виконавця"
              : "Вхід";

  /** До Google переходимо, якщо збережена спроба ще належить цій формі. */
  const beforeGoogle = (event: { preventDefault: () => void }) => {
    if (!terms.confirm()) return event.preventDefault();
    if (mode === "publish" && (!savedDraft?.pending || !ownsDraft())) {
      event.preventDefault();
      setError("Чернетка змінилася. Перевірте запит і спробуйте ще раз.");
    }
  };

  return {
    mode,
    step,
    setStep,
    email,
    changeEmail,
    digits,
    hint,
    busy,
    error,
    mock,
    cooldown,
    terms,
    captcha: { pending: captcha.pending, failed: captcha.failed },
    captchaRef: captcha.boxRef,
    bodyRef,
    codeRef,
    publish,
    sendCode,
    onDigits,
    googleHref,
    beforeGoogle,
    title,
  };
};

export type AuthPanelState = ReturnType<typeof useAuthPanel>;
