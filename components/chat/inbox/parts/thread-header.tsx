// components/chat/inbox/parts/thread-header.tsx
//
// Шапка розмови: «←» до списку, ім'я і статус, «розгорнути» (лише від 768 px) та «закрити».

import { ArrowLeft, Maximize2, Minimize2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { conversationTitle } from "@/lib/chat/display";
import type { ConversationDto } from "@/lib/chat/types";
import type { InboxSize } from "../use-inbox-motion";
import { ThreadStatus } from "./thread-status";

export const ThreadHeader = ({
  conversation,
  typing,
  size,
  onBack,
  onToggleSize,
  onClose,
}: {
  conversation: ConversationDto;
  typing: boolean;
  size: InboxSize;
  onBack: () => void;
  onToggleSize: () => void;
  onClose: () => void;
}) => (
  <header className="inbox-header">
    <Button variant="bare" onClick={onBack} aria-label="До списку" className="dr-close inbox-back">
      <ArrowLeft className="size-4" strokeWidth={2.2} />
    </Button>
    <div className="min-w-0 flex-1">
      <h2 className="truncate">{conversationTitle(conversation)}</h2>
      <ThreadStatus conversation={conversation} typing={typing} />
    </div>
    <Button
      variant="bare"
      onClick={onToggleSize}
      aria-label={size === "wide" ? "Згорнути вікно" : "Розгорнути вікно"}
      aria-pressed={size === "wide"}
      className="dr-close inbox-expand"
    >
      {size === "wide" ? <Minimize2 className="size-4" strokeWidth={2} /> : <Maximize2 className="size-4" strokeWidth={2} />}
    </Button>
    <Button variant="bare" onClick={onClose} aria-label="Закрити" className="dr-close inbox-close-thread">
      <X className="size-4" strokeWidth={2.2} />
    </Button>
  </header>
);
