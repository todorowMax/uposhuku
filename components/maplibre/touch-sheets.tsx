"use client";

// components/maplibre/touch-sheets.tsx
//
// Шторки карти на дотик: карусель коротких карток групи й коротка картка одиночного маркера. Стан і жести
// дає use-touch-sheets.ts; тут лише розмітка. Шторка — спільний примітив (фокус, Escape, свайп вниз).

import { useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { GroupPlacementAmount } from "./group-placement-amount";
import { PerformerShortCard } from "@/components/maplibre/performer-short-card";
import { useProposeWork } from "@/components/maplibre/use-propose-work";
import { writeToPerformer } from "@/components/maplibre/write-to-performer";
import type { TouchSheetsTypes } from "@/components/maplibre/use-touch-sheets";
import { useCarouselIndex } from "@/components/maplibre/use-carousel-index";
import { Button } from "@/components/ui/button";
import { Sheet, SheetBody, SheetContent, SheetTitle } from "@/components/ui/sheet";
import type { MapRequest } from "@/lib/feed/types";
import { CITIES } from "@/lib/map/cities";
import { requestRowMeta, requestRowTitle } from "@/lib/map/request-group";
import { groupTitle } from "@/lib/map/short-card";
import type { Performer } from "@/lib/map/types";

const cityName = (performer: Performer) => CITIES.find((city) => city.id === performer.cityId)?.name;

const noop = () => undefined;

/** Дії під карткою: головна «Запропонувати роботу», поруч «Написати» (ще до профілю) і «Профіль». */
const SheetActions = ({ performer, onClose, onOpenProfile }: { performer: Performer; onClose: () => void; onOpenProfile: () => void }) => {
  const proposeWork = useProposeWork(performer, onClose, noop);
  return (
    <div className="pin-sheet-actions">
      {!performer.mine && <Button onClick={proposeWork}>Запропонувати роботу</Button>}
      <div className="pin-sheet-pair">
        {!performer.mine && (
          <Button
            variant="secondary"
            onClick={() => {
              onClose();
              writeToPerformer(performer.id);
            }}
          >
            Написати
          </Button>
        )}
        <Button variant="secondary" onClick={onOpenProfile}>
          Профіль
        </Button>
      </div>
    </div>
  );
};

type Slide = { kind: "person"; performer: Performer } | { kind: "request"; request: MapRequest };

/**
 * Група на телефоні: картки людей горизонтальною каруселлю, як стопка на десктопі. Активна та, на якій зупинився
 * свайп: вона чітка й має дії під каруселлю, сусідня виглядає з краю, тож видно, що є ще. Окремої кнопки «i» немає:
 * коротка картка і є слайд.
 */
const GroupSheet = ({
  group,
  open,
  onClose,
  onZoom,
  onOpenPerson,
  onOpenRequest,
}: {
  group: TouchSheetsTypes.Group;
  open: boolean;
  onClose: () => void;
  onZoom: () => void;
  onOpenPerson: (performer: Performer) => void;
  onOpenRequest: (request: MapRequest) => void;
}) => {
  const slides: Slide[] = [...group.members.map((performer) => ({ kind: "person" as const, performer })), ...group.requests.map((request) => ({ kind: "request" as const, request }))];
  const { listRef, index, onScroll, goTo } = useCarouselIndex(slides.length);
  const active = slides[index];
  return (
    <Sheet open={open} onOpenChange={(open) => !open && onClose()}>
      <SheetContent aria-describedby={undefined}>
        <div className="group-sheet-head">
          <SheetTitle className="min-w-0 flex-1 truncate text-base font-semibold text-ink">{groupTitle(group.members.length, group.requests.length)}</SheetTitle>
          <Button variant="secondary" onClick={onZoom}>
            Наблизити
          </Button>
          <Button variant="icon" aria-label="Закрити" onClick={onClose}>
            <X aria-hidden className="size-4" />
          </Button>
        </div>
        <ul ref={listRef} className="group-carousel" onScroll={onScroll} aria-label="Виконавці й запити у групі">
          {slides.map((slide, slideIndex) => (
            <li key={slide.kind === "person" ? slide.performer.id : slide.request.id} className="group-carousel-slide" data-active={slideIndex === index || undefined} aria-current={slideIndex === index || undefined}>
              {slide.kind === "person" ? (
                <PerformerShortCard performer={slide.performer} cityName={cityName(slide.performer)} headerAction={(
                  <div className="flex shrink-0 items-start self-start">
                    <GroupPlacementAmount performer={slide.performer} onClose={onClose} />
                    <Button variant="bare" className="group-placement-profile" aria-label={`Профіль: ${slide.performer.name}`} onClick={() => onOpenPerson(slide.performer)}>
                      <ChevronRight className="size-4" aria-hidden />
                    </Button>
                  </div>
                )} />
              ) : (
                <div className="grid gap-1">
                  <p className="text-sm font-semibold text-ink">{requestRowTitle(slide.request)}</p>
                  <p className="line-clamp-3 text-sm text-ink-muted">{requestRowMeta(slide.request, 240)}</p>
                </div>
              )}
            </li>
          ))}
        </ul>
        {slides.length > 1 && (
          <div className="group-carousel-nav">
            <Button variant="icon" aria-label="Попередня картка" disabled={index === 0} onClick={() => goTo(index - 1)}>
              <ChevronLeft aria-hidden className="size-5" />
            </Button>
            <p className="text-xs text-ink-muted" aria-live="polite">
              {index + 1} з {slides.length}
            </p>
            <Button variant="icon" aria-label="Наступна картка" disabled={index === slides.length - 1} onClick={() => goTo(index + 1)}>
              <ChevronRight aria-hidden className="size-5" />
            </Button>
          </div>
        )}
        <SheetBody>
          {active?.kind === "person" && <SheetActions key={active.performer.id} performer={active.performer} onClose={onClose} onOpenProfile={() => onOpenPerson(active.performer)} />}
          {active?.kind === "request" && (
            <div className="pin-sheet-actions">
              <Button onClick={() => onOpenRequest(active.request)}>Відкрити запит</Button>
            </div>
          )}
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
};

const PinSheet = ({ performer, open, onClose, onOpenCard }: { performer: Performer; open: boolean; onClose: () => void; onOpenCard: (id: string) => void }) => (
  <Sheet open={open} onOpenChange={(open) => !open && onClose()}>
    <SheetContent aria-describedby={undefined}>
      <SheetTitle className="sr-only">{`Коротко про ${performer.name}`}</SheetTitle>
      <SheetBody>
        <PerformerShortCard performer={performer} cityName={cityName(performer)} />
        <SheetActions
          performer={performer}
          onClose={onClose}
          onOpenProfile={() => {
            onClose();
            onOpenCard(performer.id);
          }}
        />
      </SheetBody>
    </SheetContent>
  </Sheet>
);

export const TouchSheets = ({
  state,
  onOpenPerson,
  onOpenCard,
  onOpenRequest,
  onClose,
  onZoomGroup,
}: {
  state: TouchSheetsTypes.State;
  onOpenPerson: (performer: Performer) => void;
  onOpenCard: (id: string) => void;
  onOpenRequest: (request: MapRequest) => void;
  onClose: () => void;
  onZoomGroup: (feature: TouchSheetsTypes.Group["feature"]) => void;
}) => {
  // Після закриття стан порожній, а шторка ще виїжджає: показуємо останній непорожній стан, поки Radix не зніме її.
  const [last, setLast] = useState(state);
  if (state && state !== last) setLast(state);
  const view = state ?? last;
  if (!view) return null;
  const open = state !== null;
  if (view.kind === "pin") return <PinSheet performer={view.performer} open={open} onClose={onClose} onOpenCard={onOpenCard} />;
  const { group } = view;
  return (
    <GroupSheet
      group={group}
      open={open}
      onClose={onClose}
      onZoom={() => onZoomGroup(group.feature)}
      onOpenPerson={(performer) => {
        onClose();
        onOpenPerson(performer);
      }}
      onOpenRequest={(request) => {
        onClose();
        onOpenRequest(request);
      }}
    />
  );
};
