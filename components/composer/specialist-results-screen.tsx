"use client";

import { useEffect, useRef, useState } from "react";
import type { SpecialistResults } from "@/components/composer/specialist-results";
import { useSpecialistResultTelemetry } from "@/components/composer/use-specialist-result-telemetry";
import { Button } from "@/components/ui/button";
import { Screen } from "@/components/ui/screen";
import { filterPanelOpen } from "@/lib/map/filters";
import { usePerformerSnapshot } from "@/lib/map/performers";
import { specialistSearchInput } from "@/lib/map/request-tags";
import { pluralUk } from "@/lib/map/short-card";
import { closeSpecialistList, restoreSpecialistList, specialistListStore, suspendListForProfile, useCanOpenSpecialistList } from "@/lib/map/specialist-list";
import { useSpecialistResults } from "@/lib/map/use-specialist-results";
import { openProfileStore, useOpenProfile } from "@/lib/profile/navigation";
import { useStore } from "@/lib/store";
import { trackResultsListOpened } from "@/lib/telemetry/first-visit";
import { openAfterLayers } from "@/lib/ui/use-layer-history";

export namespace SpecialistResultsScreenTypes {
  export type Props = { load: () => Promise<typeof SpecialistResults> };
  export type AfterClose = { kind: "profile"; id: string } | { kind: "filters" } | { kind: "publish" } | null;
}

const RESULT_COUNT = ["спеціаліст", "спеціалісти", "спеціалістів"] as const;

export const SpecialistResultsScreen = ({ load }: SpecialistResultsScreenTypes.Props) => {
  const [Body, setBody] = useState<typeof SpecialistResults | null>(null);
  const [loadError, setLoadError] = useState(false);
  const list = useStore(specialistListStore);
  const description = useStore(specialistSearchInput);
  const openProfileId = useStore(openProfileStore);
  const openProfile = useOpenProfile();
  const canOpen = useCanOpenSpecialistList();
  const open = list.status === "open" && canOpen;
  const afterClose = useRef<SpecialistResultsScreenTypes.AfterClose>(null);
  const wasInProfile = useRef(false);
  const { hasResult } = usePerformerSnapshot();
  const search = useSpecialistResults();
  const count = search.ids.length;

  useEffect(() => {
    if (!canOpen && list.status !== "closed") closeSpecialistList();
  }, [canOpen, list.status]);

  useEffect(() => {
    if (list.status !== "profile") return;
    if (openProfileId === list.restore.id && openProfileId !== null) {
      wasInProfile.current = true;
    } else if (wasInProfile.current) {
      wasInProfile.current = false;
      restoreSpecialistList();
    }
  }, [list.status, list.restore.id, openProfileId]);

  const resultsVisible = open && Body !== null && hasResult;
  // Воронка враховує відкриття лише після показу результату цієї спроби.
  useSpecialistResultTelemetry("list", resultsVisible);
  useEffect(() => {
    if (resultsVisible) trackResultsListOpened();
  }, [resultsVisible]);

  useEffect(() => {
    if (!open || Body || loadError) return;
    let active = true;
    void load().then((component) => {
      if (active) setBody(() => component);
    }, () => {
      if (active) setLoadError(true);
    });
    return () => { active = false; };
  }, [open, Body, loadError, load]);

  const onClosed = () => {
    const next = afterClose.current;
    afterClose.current = null;
    if (next?.kind === "profile") {
      openAfterLayers(() => openProfile(next.id, "list"));
    } else if (next?.kind === "filters") {
      openAfterLayers(() => filterPanelOpen.set(true));
    } else if (next?.kind === "publish") {
      openAfterLayers(() => {
        const target = document.querySelector<HTMLElement>("[data-publish-request]:not(:disabled)") ?? document.getElementById("request");
        target?.focus({ preventScroll: true });
      });
    } else {
      window.requestAnimationFrame(() => list.trigger?.focus({ preventScroll: true }));
    }
  };

  const profile = (id: string, top: number) => {
    afterClose.current = { kind: "profile", id };
    suspendListForProfile(id, top);
  };
  const filter = () => {
    afterClose.current = { kind: "filters" };
    closeSpecialistList();
  };
  const publish = () => {
    afterClose.current = { kind: "publish" };
    closeSpecialistList();
  };

  const subtitle = hasResult ? pluralUk(count, RESULT_COUNT) : null;
  return (
    <Screen
      open={open}
      desktop="panel"
      title="Спеціалісти"
      onOpenChange={(next) => { if (!next) closeSpecialistList(); }}
      onOpenAutoFocus={(event) => {
        if (Body && list.restore.id && search.ids.includes(list.restore.id)) event.preventDefault();
      }}
      onClosed={onClosed}
      action={subtitle && <span role="status" className="text-sm text-ink-muted">{subtitle}</span>}
      footer={hasResult && count === 0 && description.hasDescription
        ? <Button variant="secondary" className="w-full" onClick={publish}>Перейти до публікації</Button>
        : undefined}
    >
      {Body ? (
        <Body restore={list.restore} onClose={closeSpecialistList} onFilters={filter} onOpenProfile={profile} />
      ) : (
        <div className="grid gap-3">
          <p role="status">{loadError ? "Не вдалося відкрити список" : "Відкриваємо список…"}</p>
          {loadError && <Button variant="secondary" onClick={() => setLoadError(false)}>Спробувати ще раз</Button>}
        </div>
      )}
    </Screen>
  );
};
