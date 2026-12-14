"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import { ArrowUp } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { applyGlassPreference } from "@/lib/ui/glass";
import { useExitMount } from "@/lib/ui/use-exit-mount";
import { useKeyboardInset } from "@/lib/ui/use-keyboard-inset";
import { useMediaQuery } from "@/lib/ui/use-media-query";
import { setSpecialistSearchInput } from "@/lib/map/request-tags";
import { openSpecialistList, specialistListStore } from "@/lib/map/specialist-list";
import { useSpecialistSearchInput } from "@/lib/map/use-specialist-search-input";
import { setMapMode } from "@/lib/feed/map-requests";
import { DraftLibraryControl } from "@/components/composer/draft-library-control";
import { Attachments } from "@/components/composer/attachments";
import { FilePickerButton } from "@/components/composer/file-picker-button";
import { RequestTagRow } from "@/components/composer/request-tag-row";
import { RequestAudience } from "@/components/composer/request-audience";
import { useRequestFiles } from "@/components/composer/use-request-files";
import { useRequestTags } from "@/components/composer/use-request-tags";
import { SpecialistFilters } from "@/components/composer/specialist-filters";
import { SpecialistListButton } from "@/components/composer/specialist-list-button";
import { EMPTY_PARAMS, RequestParams, type RequestParamsValue } from "@/components/composer/request-params";
import { FirstSteps } from "@/components/first-steps/lazy-first-steps";
import { useFirstStepsAvailability } from "@/components/map/use-first-steps-availability";
import { AuthPanel } from "@/components/auth/auth-panel";
import { RequestDock } from "@/components/requests/request-dock";
import { RequestTextMirror } from "@/components/composer/parts/request-text-mirror";
import { SpecialistCoverage } from "@/components/composer/parts/specialist-coverage";
import { RestoreNotice } from "@/components/requests/restore-notice";
import { authFlowStore, requestsStore, sessionStore, showMyRequests } from "@/lib/auth/client";
import { offersCollapsedStore, useActiveRequest } from "@/lib/requests/offers";
import { useSidePanelOpen, useSidePanelWide } from "@/lib/requests/side-panel";
import { loadDraft } from "@/lib/requests/draft";
import { draftPublicationStore } from "@/lib/requests/draft-lifecycle";
import { useDraftLinkImport } from "@/components/composer/use-draft-link-import";
import { REQUEST_TEXT_MAX, REQUEST_TEXT_MIN } from "@/lib/requests/types";
import { useStore } from "@/lib/store";
import { EVENTS, track } from "@/lib/telemetry/track";
import { markExplicitSearch, trackComposerInputStarted, trackComposerReady, trackRequestSubmitClicked } from "@/lib/telemetry/first-visit";
import { useProposeTarget } from "./use-propose-target";

const DraftLinkNotice = dynamic(() => import("./draft-link-notice").then((module) => module.DraftLinkNotice), {
  ssr: false,
});

/** Скільки рядків поле показує, перш ніж почати прокручуватися всередині. */
const MAX_ROWS = 5;
const MOBILE_MAX_ROWS = 3;

export namespace RequestComposerTypes {
  export type Props = { children?: ReactNode };
}

/**
 * Поле запиту над картою. Спершу компактне, як у асистента в ukoshiku:
 * один рядок і маленька кнопка праворуч, карта під ним майже вся видна.
 * Коли людина натискає на поле, воно розкривається на два поверхи: текст
 * на всю ширину згори, дії знизу, і росте під текст до п'яти рядків.
 * Файли (скріпка в нижньому ряду) лише для тих, хто увійшов: вони вантажаться в R2 одразу після вибору,
 * а в чернетку йдуть їхні id (components/composer/use-request-files, app/api/request-files).
 *
 * Enter у полі відкриває результати пошуку. Окрема кнопка підтверджує публікацію.
 */
export const RequestComposer = ({ children }: RequestComposerTypes.Props) => {
  const [text, setText] = useState("");
  const [inputPhase, setInputPhase] = useState<"closed" | "wide" | "opening" | "open" | "closing">("closed");
  const [narrowing, setNarrowing] = useState(false);
  const [params, setParams] = useState<RequestParamsValue>(EMPTY_PARAMS);
  const tags = useRequestTags(text);
  const files = useRequestFiles();
  const { mentions, selected, suggestions } = tags;
  const authFlow = useStore(authFlowStore);
  const authSheet = useExitMount(authFlow);
  const specialistList = useStore(specialistListStore);
  const listActive = specialistList.status !== "closed";
  const publishingId = useStore(draftPublicationStore);
  const publishing = Boolean(publishingId && loadDraft()?.attemptId === publishingId);
  const session = useStore(sessionStore);
  const requests = useStore(requestsStore);
  /**
   * Компактна панель активного запиту стоїть на місці поля, доки людина
   * не натисне «Новий запит». Карта й пропозиції відповідають активному запиту.
   */
  const activeRequest = useActiveRequest();
  const sidePanelOpen = useSidePanelOpen();
  const sidePanelWide = useSidePanelWide();
  const showFirstSteps = useFirstStepsAvailability(session.status === "guest");
  const requestCount = session.status === "user" ? (requests?.length ?? 0) : 0;
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const mirrorRef = useRef<HTMLDivElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const narrowViewport = useMediaQuery("(max-width: 639px)");
  useKeyboardInset(formRef, narrowViewport);
  const phaseTimerRef = useRef<number | null>(null);
  const focusTracked = useRef(false);
  const tagsTracked = useRef(false);
  const wide = inputPhase !== "closed" && !narrowing;
  const expanded = inputPhase === "opening" || inputPhase === "open" || inputPhase === "closing";
  const actionsVisible = inputPhase === "open" || inputPhase === "opening";

  useEffect(() => () => {
    if (phaseTimerRef.current !== null) window.clearTimeout(phaseTimerRef.current);
  }, []);

  const clearPhaseTimer = useCallback(() => {
    if (phaseTimerRef.current !== null) window.clearTimeout(phaseTimerRef.current);
    phaseTimerRef.current = null;
  }, []);

  const openInput = () => {
    if (!focusTracked.current) {
      focusTracked.current = true;
      track(EVENTS.composerFocused);
    }
    if (inputPhase === "open" || inputPhase === "opening") return;
    clearPhaseTimer();
    setNarrowing(false);
    if (inputPhase === "closing") {
      setInputPhase("open");
      return;
    }
    setInputPhase("wide");
    phaseTimerRef.current = window.setTimeout(() => {
      setInputPhase("opening");
      phaseTimerRef.current = window.setTimeout(() => {
        setInputPhase("open");
        phaseTimerRef.current = null;
      }, 680);
    }, inputPhase === "closed" ? 240 : 0);
  };

  const proposeLabel = useProposeTarget(inputPhase, () => {
    openInput();
    inputRef.current?.focus();
  });

  const closeInput = useEffectEvent(() => {
    if (inputPhase === "closed" || inputPhase === "closing" || text.trim() !== "" || files.items.length > 0) return;
    clearPhaseTimer();
    if (inputPhase === "wide") {
      setInputPhase("closed");
      return;
    }
    setInputPhase("closing");
    setNarrowing(false);
    phaseTimerRef.current = window.setTimeout(() => {
      setNarrowing(true);
      phaseTimerRef.current = window.setTimeout(() => {
        setInputPhase("closed");
        setNarrowing(false);
        phaseTimerRef.current = null;
      }, 380);
    }, 300);
  });

  useEffect(() => {
    if (inputPhase === "closed") return;
    const onOutsideClick = (event: MouseEvent) => {
      const target = event.target as Element;
      // Вибір тегу відкривається поза формою (портал), але це ще наше поле.
      if (target.closest?.('[data-slot="popover-content"], [data-slot="sheet-content"]')) return;
      if (!formRef.current?.contains(target)) closeInput();
    };
    document.addEventListener("click", onOutsideClick);
    return () => document.removeEventListener("click", onOutsideClick);
  }, [inputPhase]);

  // Перший раз, коли з тексту з'явився тег: чи розуміє словник, що пишуть люди.
  useEffect(() => {
    if (tagsTracked.current || mentions.length === 0) return;
    tagsTracked.current = true;
    track(EVENTS.composerTagsDetected, { tags: mentions.length });
  }, [mentions]);

  // Під час набору фільтр застосовується із затримкою. Пошук за Enter бере поточний ввід.
  const activeTags = activeRequest?.status === "open" ? activeRequest.tags.map((tag) => tag.id).join(",") : "";
  const activeTagIds = useMemo(() => activeTags ? activeTags.split(",") : [], [activeTags]);
  const hasDescription = Boolean(text.trim());
  useSpecialistSearchInput(activeRequest ? activeTagIds : selected, !activeRequest && hasDescription, Boolean(activeRequest));

  const library = useDraftLinkImport({ text, setText, params, setParams, tags, files, selected, inputRef,
    setInputPhase, setNarrowing, clearPhaseTimer });
  const { link, issue, fromLink, storedWithFiles, attempt, expiredDate, paramsVersion, pendingReview } = library;
  const composerLocked = publishing || authFlow?.mode === "publish" || pendingReview;

  // ChromeReveal makes the field visible at hydration. Confirm it can take input before tracking.
  useEffect(() => {
    if (activeRequest || authFlow || composerLocked) return;
    const frame = window.requestAnimationFrame(() => {
      const field = inputRef.current;
      if (field && !field.matches(":disabled") && field.getClientRects().length && getComputedStyle(field).visibility === "visible") trackComposerReady();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeRequest, authFlow, composerLocked]);

  /*
   * Висота під текст. Скидаємо в auto перед виміром, інакше scrollHeight
   * пам'ятає стару висоту й поле вміє лише рости. useLayoutEffect, щоб
   * нова висота потрапила в той самий кадр, що й символ.
   */
  useLayoutEffect(() => {
    const textarea = inputRef.current;
    if (!textarea) return;
    const styles = window.getComputedStyle(textarea);
    const lineHeight = Number.parseFloat(styles.lineHeight) || 24;
    if (inputPhase === "closed" || inputPhase === "wide" || inputPhase === "closing") {
      textarea.style.height = `${lineHeight + 16}px`;
      textarea.style.overflowY = "hidden";
      textarea.scrollTop = 0;
      return;
    }
    textarea.style.height = "auto";
    // Під час розкриття CSS ще анімує відступи з 8+8 до 2+4 px.
    // Висота має одразу рахуватися за кінцевими 6 px, інакше наприкінці
    // вона зменшується, коли фаза змінюється з opening на open.
    const currentPadding = Number.parseFloat(styles.paddingTop) + Number.parseFloat(styles.paddingBottom);
    const finalPadding = 6;
    const natural = textarea.scrollHeight - currentPadding + finalPadding;
    const maxHeight = lineHeight * (narrowViewport ? MOBILE_MAX_ROWS : MAX_ROWS) + finalPadding;
    const minHeight = lineHeight * (narrowViewport ? 1 : 2) + finalPadding;
    textarea.style.height = `${Math.max(minHeight, Math.min(natural, maxHeight))}px`;
    textarea.style.overflowY = natural > maxHeight ? "auto" : "hidden";
  }, [text, inputPhase, narrowViewport]);

  // Скло під полем лише там, де розмиття не гальмує (lib/ui/glass.ts).
  useEffect(applyGlassPreference, []);

  /*
   * Чернетку кладемо в браузер до входу: після Google сторінка
   * перезавантажується, і без неї запит загубився б.
   */
  const isComposerLocked = () => pendingReview || authFlowStore.get()?.mode === "publish" ||
    Boolean(draftPublicationStore.get() && draftPublicationStore.get() === loadDraft()?.attemptId);
  const guardedTags = {
    ...tags,
    removeTag: (id: string) => { if (!isComposerLocked()) tags.removeTag(id); },
    addTag: (id: string, source?: Parameters<typeof tags.addTag>[1]) => { if (!isComposerLocked()) tags.addTag(id, source); },
    toggleTag: (id: string) => !isComposerLocked() && tags.toggleTag(id),
  };

  const canPublish = text.trim().length >= REQUEST_TEXT_MIN;
  const submit = () => {
    if (isComposerLocked() || !canPublish || session.status === "loading") return;
    // Запит з файлами, що ще вантажаться, пішов би без них.
    if (files.busy) return;
    const saved = library.preparePublish();
    if (!saved) return;
    const { draft } = saved;
    trackRequestSubmitClicked({ tags: draft.tags.length, has_budget: Boolean(draft.budget), has_city: Boolean(draft.cityId), files: draft.files.length });
    authFlowStore.set({ mode: "publish", attemptId: saved.attemptId });
  };

  const onPublished = () => {
    library.afterPublish();
    setMapMode("performers");
    offersCollapsedStore.set(true);
    setText("");
    clearPhaseTimer();
    setInputPhase("closed");
    setNarrowing(false);
    setParams(EMPTY_PARAMS);
    tags.reset();
    files.reset();
  };

  // Enter шукає, Shift+Enter переносить рядок, як у чатах.
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229) return;
    event.preventDefault();
    if (isComposerLocked()) return;
    markExplicitSearch();
    setSpecialistSearchInput(selected, hasDescription);
    openSpecialistList(event.currentTarget);
  };

  // Навіть коли тегів ще нема, під текстом стоїть «+ Додати тег».
  const showError = Boolean(link.kind === "error" || link.kind === "incoming" || issue || storedWithFiles || expiredDate || attempt?.result === "failed");
  const showNotice = Boolean(showError || link.kind === "loading" || fromLink);
  const notice = showError ? <DraftLinkNotice status={library} /> : showNotice ? (
    <p role="status" className="text-sm text-ink-muted">
      {link.kind === "loading" ? "Відкриваємо запит…" : "Перевірте опис і опублікуйте запит."}
    </p>
  ) : null;
  const submitLabel = session.status === "user" ? "Опублікувати запит" : "Увійти й опублікувати запит";
  const hasTray = showNotice || selected.length > 0 || suggestions.length > 0 || text.trim() !== "" || files.items.length > 0;

  const previousNotice = useRef({ link: null as typeof link | null, showError: false });
  useEffect(() => {
    const previous = previousNotice.current;
    previousNotice.current = { link, showError };
    // A notice already shown must not reopen an explicitly closed editor.
    const newLinkNotice = link !== previous.link && (link.kind === "loading" || link.kind === "error" || link.kind === "incoming");
    if ((!newLinkNotice && (!showError || previous.showError)) || !showNotice || activeRequest ||
      (inputPhase !== "closed" && inputPhase !== "closing")) return;
    clearPhaseTimer();
    queueMicrotask(() => {
      setNarrowing(false);
      setInputPhase("open");
    });
  }, [link, showError, activeRequest, showNotice, inputPhase, clearPhaseTimer]);

  useLayoutEffect(() => {
    const form = formRef.current;
    if (!form) return;
    const measure = () => {
      if (inputPhase === "closed" || inputPhase === "wide" || inputPhase === "closing") {
        form.style.height = "58px";
        return;
      }
      const trayHeight = form.querySelector<HTMLElement>(".composer-tray")?.offsetHeight ?? 0;
      // Беремо кінцеву висоту textarea й відступів, а не їхні проміжні
      // значення під час CSS-переходу: інакше контейнер змінює ціль на льоту.
      const fieldHeight = Number.parseFloat(inputRef.current?.style.height ?? "") || 40;
      // На телефоні дії можуть займати кілька рядків.
      const actionsHeight = Math.max(40, form.querySelector<HTMLElement>(".composer-actions")?.offsetHeight ?? 40);
      const height = 12 + 10 + fieldHeight + actionsHeight + 6 + (trayHeight ? trayHeight + 6 : 0);
      form.style.height = `${Math.max(58, Math.ceil(height))}px`;
    };
    measure();
    if (!expanded || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    for (const selector of [".composer-tray", ".composer-field", ".composer-actions"]) {
      const element = form.querySelector(selector);
      if (element) observer.observe(element);
    }
    return () => observer.disconnect();
  }, [inputPhase, expanded, text, selected, suggestions, files.items, files.notice, showNotice, issue, link, storedWithFiles]);

  return (
    <>
    <div
      data-top-stack
      className={`pointer-events-none absolute inset-x-0 top-0 z-[var(--z-controls)] flex flex-col items-center px-4 pt-[max(1.5rem,env(safe-area-inset-top))] transition-[padding] duration-300 sm:pt-14 ${
        sidePanelOpen ? (sidePanelWide ? "lg:pr-[calc(min(50vw,760px)+36px)]" : "lg:pr-[428px]") : ""
      }`}
    >
      <RestoreNotice />
      {!activeRequest && !authFlow && <SpecialistCoverage expanded={wide} />}
      {activeRequest && requests && <RequestDock key={activeRequest.id} requests={requests} active={activeRequest}>{notice}</RequestDock>}
      <span className="sr-only" role="status">{publishing ? "Публікуємо запит. Зачекайте завершення." : ""}</span>
      <form
        aria-busy={publishing || undefined}
        hidden={Boolean(activeRequest)}
        ref={formRef}
        onSubmit={(event) => event.preventDefault()}
        data-expanded={expanded}
        data-wide={wide}
        data-actions-visible={actionsVisible}
        data-phase={inputPhase}
        data-tray={expanded && hasTray}
        className="composer glass-panel pointer-events-auto relative w-full"
      >
        {expanded && hasTray && (
          <div className="composer-tray">
            {notice}
            {publishing && <p className="text-sm text-ink-muted">Публікуємо запит. Зачекайте завершення.</p>}
            <fieldset disabled={composerLocked} className="contents">
              <legend className="sr-only">Теги й файли запиту</legend>
              <Attachments items={files.items} notice={files.notice} onRemove={(id) => { if (!isComposerLocked()) files.remove(id); }} />
              <RequestTagRow tags={guardedTags} canPropose={session.status === "user"} />
            </fieldset>
          </div>
        )}

        <fieldset disabled={composerLocked} className="contents">
        <legend className="sr-only">Редагування запиту</legend>
        <label htmlFor="request" className="sr-only">
          {proposeLabel ?? "Що потрібно створити?"}
        </label>
        <div className="composer-field">
          <RequestTextMirror ref={mirrorRef} text={text} mentions={mentions} />
          <Textarea
            id="request"
            variant="bare"
            ref={inputRef}
            value={text}
            onChange={(event) => {
              if (isComposerLocked()) return;
              const value = event.target.value;
              if (value !== text) trackComposerInputStarted();
              setText(value);
              if (!value.trim()) tags.reset();
            }}
            onFocus={openInput}
            onKeyDown={onKeyDown}
            onScroll={(event) => {
              if (mirrorRef.current) mirrorRef.current.scrollTop = event.currentTarget.scrollTop;
            }}
            rows={1}
            maxLength={REQUEST_TEXT_MAX}
            placeholder={proposeLabel ?? "Що потрібно створити?"}
            className="composer-input relative resize-none bg-transparent text-base leading-6 text-ink outline-none placeholder:text-ink-muted/80"
          />
        </div>

        {expanded && (
          <div className="composer-actions">
            {session.status === "user" && <FilePickerButton onPick={(event) => { if (!isComposerLocked()) files.pick(event); }} tabIndex={actionsVisible ? 0 : -1} />}
            <RequestParams key={paramsVersion} value={params} onChange={(value) => { if (!isComposerLocked()) setParams(value); }} />
            {canPublish && <RequestAudience className="composer-audience" descriptionId="request-audience" shared={params.channel}
              onChange={(channel) => { if (!isComposerLocked()) setParams((current) => ({ ...current, channel })); }} />}
            <div className="composer-search-actions">
              <SpecialistListButton tags={selected} hasDescription={hasDescription} expanded />
              {canPublish && (
                <Button variant="secondary" onClick={submit} tabIndex={actionsVisible ? 0 : -1} data-publish-request
                  disabled={files.busy || session.status === "loading"} aria-describedby="request-audience">
                  {submitLabel}
                </Button>
              )}
            </div>
          </div>
        )}

        <span className="composer-compact-send-wrap">
          <Button
            variant="bare"
            aria-label="Описати задачу"
            aria-hidden={expanded}
            tabIndex={expanded ? -1 : 0}
            onClick={() => { inputRef.current?.focus(); openInput(); }}
            className="composer-compact-send flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--brand-solid)] text-white hover:bg-[var(--brand-solid-hover)]"
          >
            <ArrowUp className="size-[18px]" />
          </Button>
        </span>
        {showFirstSteps && !listActive && <FirstSteps audience="customer" />}
        </fieldset>
      </form>

      {authSheet.shown && <AuthPanel key={authSheet.shown.mode} flow={authSheet.shown} open={authSheet.open} onPublished={onPublished} />}
      {!authFlow && !activeRequest ? (
        <SpecialistFilters
          expanded={wide}
          listAction={!expanded && <SpecialistListButton tags={selected} hasDescription={hasDescription} expanded={false} />}
          myRequests={requestCount > 0 ? { count: requestCount, onOpen: showMyRequests } : null}
        />
      ) : null}
    </div>
    <div className="bottom-controls">
      {children}
      {!listActive && <DraftLibraryControl drafts={library.drafts} currentId={library.editorId} stale={library.stale} inputRef={inputRef}
        blocked={Boolean(authFlow || publishing || files.busy || files.items.length || link.kind === "loading" ||
          link.kind === "incoming" || library.drafts.some(({ pending }) => pending))}
        onSelect={library.selectDraft} onDelete={library.deleteDraft} />}
    </div>
    </>
  );
};
