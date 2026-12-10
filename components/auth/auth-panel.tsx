"use client";

import { lazy, Suspense, useCallback, useMemo, useRef } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { authFlowStore, type AuthFlow } from "@/lib/auth/client";
import { loadDraft, type StoredDraft } from "@/lib/requests/draft";
import { finishDraftAttempt } from "@/lib/requests/draft-lifecycle";
import type { PublishedRequest } from "@/lib/requests/types";

const AuthPanelForm = lazy(() => import("./auth-panel-form").then((module) => ({ default: module.AuthPanelForm })));

export namespace AuthPanelScreenTypes {
  export type Props = { flow: NonNullable<AuthFlow>; open: boolean; onPublished: (request: PublishedRequest) => void };
  export type Intent = { flow: AuthFlow; savedDraft: StoredDraft | null };
  export type LoadingProps = { close: () => void };
}

const AuthPanelLoading = ({ close }: AuthPanelScreenTypes.LoadingProps) => (
  <SheetBody className="auth-sheet grid gap-4">
    <SheetTitle className="auth-dialog-title">Вхід</SheetTitle>
    <p role="status" className="auth-lead">Відкриваємо форму входу…</p>
    <Button variant="secondary" onClick={close}>Скасувати</Button>
  </SheetBody>
);

// Sheet owns focus and history during loading and after its form replaces the fallback.
export const AuthPanel = ({ flow, open, onPublished }: AuthPanelScreenTypes.Props) => {
  const intent = useMemo(() => ({ flow, savedDraft: flow.mode === "publish" ? loadDraft() : null }), [flow]);
  const locked = useRef(false);
  const setLocked = useCallback((value: boolean) => { locked.current = value; }, []);
  const close = () => {
    if (locked.current || authFlowStore.get() !== intent.flow) return;
    if (flow.mode === "publish") finishDraftAttempt("cancelled", intent.savedDraft?.attemptId ?? null);
    authFlowStore.set(null);
  };
  const hold = (event: Event) => { if (locked.current) event.preventDefault(); };

  return (
    <Sheet open={open} onOpenChange={(open) => { if (!open) close(); }}>
      <SheetContent onEscapeKeyDown={hold} onPointerDownOutside={hold} onInteractOutside={hold} onOpenAutoFocus={(event) => {
        const field = document.getElementById("auth-email");
        if (!field) return;
        event.preventDefault();
        field.focus({ preventScroll: true });
      }}>
        <SheetDescription className="sr-only">Вхід у сервіс за поштою й кодом або через Google.</SheetDescription>
        <Suspense fallback={<AuthPanelLoading close={close} />}>
          <AuthPanelForm key={intent.savedDraft?.attemptId ?? flow.mode} onPublished={onPublished} intent={intent} close={close} setLocked={setLocked} />
        </Suspense>
      </SheetContent>
    </Sheet>
  );
};
