"use client";

// components/chat/inbox/thread.tsx
//
// Открита розмова: шапка, рядок угоди (56 px), стрічка, поле повідомлення і шари над чатом: шторки (список угод,
// «+») та екрани (угода, умови, пропозиція за відгуком).

import dynamic from "next/dynamic";
import { createPortal } from "react-dom";
import { PhoneNeeded } from "@/components/phone/phone-needed";
import { DealScreen } from "@/components/deals/deal-screen/deal-screen";
import { isOtherGone } from "@/lib/chat/display";
import { CHAT_PHOTOS_MAX, type ConversationDto } from "@/lib/chat/types";
import { AttachSheet } from "./parts/attach-sheet";
import { Composer } from "./parts/composer";
import { DealListSheet } from "./parts/deal-list-sheet";
import { DealRow } from "./parts/deal-row";
import { FormBookmark } from "./parts/form-bookmark";
import { MessageList } from "./parts/message-list";
import { useExitMount } from "@/lib/ui/use-exit-mount";
import { PhotoViewer } from "./parts/photo-viewer";
import { ThreadHeader } from "./parts/thread-header";
import { useThread } from "./use-thread";
import type { InboxSize } from "./use-inbox-motion";

// Форми умов вантажимо, коли їх відкривають: до того їхній код не входить у перше завантаження карти.
const DealComposerScreen = dynamic(() => import("@/components/deals/deal-composer/deal-composer-screen").then((module) => module.DealComposerScreen), { ssr: false });
const TermsScreen = dynamic(() => import("@/components/deals/terms-form/terms-screen").then((module) => module.TermsScreen), { ssr: false });

export const Thread = ({
  conversation,
  size,
  onRead,
  onBack,
  onClose,
  onToggleSize,
  bookmarkSlot,
}: {
  conversation: ConversationDto;
  size: InboxSize;
  onRead: (conversationId: string) => void;
  onBack: () => void;
  onClose: () => void;
  onToggleSize: () => void;
  /** Місце для закладки поза вмістом вікна: вона виступає за його лівий край. */
  bookmarkSlot: HTMLElement | null;
}) => {
  const { chat, screen, setScreen, form, resumeForm, finishForm, selectedDeal, shownDeal, dropClosedDeal, response, listRef, onScroll, unseen, live, toBottom, rowRef, closeScreen, photos, photoError, sendError, fileRef, addFiles, removePhoto, deals, ready, apply, reload, draft, type, submit, canSend, viewer, setViewer, sheet, setSheet, toggleDeal, pressDealRow, openScreenAfterClose, attachPhoto, loadEarlier } = useThread(conversation, onRead);
  const photo = useExitMount(viewer);
  const role = conversation.role;
  const managed = conversation.other.managed;
  const emptyChat = chat.lines.length === 0 && !conversation.lastMessage;

  return (
    <>
      <ThreadHeader conversation={conversation} typing={chat.typing} size={size} onBack={onBack} onToggleSize={onToggleSize} onClose={onClose} />
      {(!managed || deals.length > 0) && (
        <DealRow ready={ready} deals={deals} role={role} response={response} panelOpen={Boolean(selectedDeal)} gone={isOtherGone(conversation)} onOpen={pressDealRow} openRef={rowRef} />
      )}
      {chat.needsPhone && <PhoneNeeded title="Підтвердіть номер, щоб читати листування" action="conversation.messages.read" />}
      <MessageList
        ref={listRef}
        lines={chat.lines}
        deals={deals}
        loaded={chat.loaded}
        error={Boolean(chat.error)}
        empty={emptyChat}
        managed={managed}
        live={live}
        hasMore={chat.hasMore}
        earlier={chat.earlier}
        onLoadEarlier={loadEarlier}
        unseen={unseen}
        onScroll={onScroll}
        onJumpDown={toBottom}
        onPhoto={setViewer}
        onOpenDeal={toggleDeal}
      />
      <Composer
        draft={draft}
        placeholder={emptyChat ? "Опишіть задачу" : "Повідомлення"}
        photos={photos}
        photoError={photoError}
        sendError={sendError}
        canSend={canSend}
        gone={isOtherGone(conversation)}
        fileRef={fileRef}
        onType={type}
        onSubmit={() => void submit()}
        onPlus={() => setSheet("attach")}
        onFiles={(files) => void addFiles(files)}
        onRemovePhoto={removePhoto}
      />
      {photo.shown && <PhotoViewer url={photo.shown} open={photo.open} onClose={() => setViewer(null)} />}

      <AttachSheet
        open={sheet === "attach"}
        photoDisabled={photos.length >= CHAT_PHOTOS_MAX}
        onOpenChange={(open) => !open && setSheet(null)}
        onTerms={managed ? undefined : () => openScreenAfterClose({ kind: "terms" })}
        onPhoto={attachPhoto}
      />
      <DealListSheet
        open={sheet === "deals"}
        deals={deals}
        role={role}
        onOpenChange={(open) => !open && setSheet(null)}
        onPick={(deal) => openScreenAfterClose({ kind: "deal", id: deal.id })}
        onNew={managed ? undefined : () => openScreenAfterClose({ kind: "terms" })}
      />

      {shownDeal && <DealScreen key={shownDeal.id} deal={shownDeal} role={role} open={Boolean(selectedDeal)} onOpenChange={closeScreen} onChanged={apply} onClosed={dropClosedDeal} />}
      {resumeForm && bookmarkSlot && createPortal(<FormBookmark onOpen={resumeForm} />, bookmarkSlot)}
      {!managed && form === "terms" && (
        <TermsScreen
          open={screen?.kind === "terms"}
          conversation={conversation}
          onOpenChange={closeScreen}
          onDone={() => {
            finishForm();
            setScreen(null);
            reload();
          }}
        />
      )}
      {!managed && form === "composer" && response && (
        <DealComposerScreen
          open={screen?.kind === "composer"}
          response={response}
          onOpenChange={closeScreen}
          onDone={(deal) => {
            finishForm();
            apply(deal);
            openScreenAfterClose({ kind: "deal", id: deal.id });
          }}
        />
      )}
    </>
  );
};
