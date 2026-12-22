"use client";

import { useEffect, useLayoutEffect } from "react";
import { ArrowLeft, Loader2, MapPin, X } from "@/components/icons";
import { AuthCodeStep } from "@/components/auth/parts/auth-code-step";
import { AuthEmailStep } from "@/components/auth/parts/auth-email-step";
import { useAuthPanel } from "@/components/auth/use-auth-panel";
import { Button } from "@/components/ui/button";
import { SheetBody, SheetTitle } from "@/components/ui/sheet";
import type { AuthPanelScreenTypes } from "./auth-panel";
import type { PublishedRequest } from "@/lib/requests/types";

export namespace AuthPanelFormTypes {
  export type Props = {
    onPublished: (request: PublishedRequest) => void;
    intent: AuthPanelScreenTypes.Intent;
    close: () => void;
    setLocked: (value: boolean) => void;
  };
}

export const AuthPanelForm = ({ onPublished, intent, close, setLocked }: AuthPanelFormTypes.Props) => {
  const { bodyRef, codeRef, captchaRef, ...auth } = useAuthPanel(onPublished, intent);
  const { step } = auth;
  const publishing = step === "publishing";

  useLayoutEffect(() => {
    setLocked(publishing);
    return () => setLocked(false);
  }, [setLocked, publishing]);

  // The same Sheet stays mounted while its form loads.
  useEffect(() => {
    let active = true;
    queueMicrotask(() => { if (active) document.getElementById("auth-email")?.focus({ preventScroll: true }); });
    return () => { active = false; };
  }, []);

  return (
    <SheetBody className="auth-sheet grid gap-4">
      <div className="auth-dialog-header">
        {step === "code" && (
          <Button variant="icon" onClick={() => auth.setStep("email")} aria-label="Змінити пошту" className="auth-back">
            <ArrowLeft className="size-4" />
          </Button>
        )}
        {!publishing && (
          <Button variant="icon" onClick={close} aria-label="Закрити" className="auth-close">
            <X className="size-4" />
          </Button>
        )}
        <span className="auth-hero-icon" aria-hidden="true">
          <MapPin className="size-5" />
        </span>
        <SheetTitle className="auth-dialog-title">{auth.title}</SheetTitle>
      </div>

      <div ref={bodyRef} className="auth-sheet-step">
        {step === "email" && <AuthEmailStep {...auth} />}
        {step === "code" && <AuthCodeStep {...auth} codeRef={codeRef} />}
        {publishing && (
          <div className="grid justify-items-center gap-3 py-6 text-sm text-ink-muted">
            <Loader2 className="size-6 animate-spin text-brand" />
            Показуємо запит виконавцям…
          </div>
        )}
        {step === "failed" && (
          <>
            <p role="alert" className="auth-lead">
              {auth.error}
            </p>
            {auth.publishFailure === "rejected" && <Button onClick={() => void auth.publish()}>Спробувати ще раз</Button>}
            {auth.publishFailure === "unknown" && <Button onClick={() => void auth.checkPublish()}>Мої запити</Button>}
            {auth.publishFailure === "stale" && <Button onClick={close}>Повернутися до запиту</Button>}
          </>
        )}
      </div>
      {/* Віджет Turnstile живе між кроками, щоб повторний лист мав свіжий токен; поки людину не треба перевіряти, він порожній. */}
      <div ref={captchaRef} />
    </SheetBody>
  );
};
