"use client";

// components/chat/inbox/parts/thread-status.tsx
//
// Рядок під іменем у шапці розмови: «друкує…» або роль. У замовника з опублікованим профілем виконавця «також …»
// веде на цей профіль: звичайним кліком вікном поверх карти, з модифікатором як будь-яке посилання.

import Link from "next/link";
import { alsoLabel, roleLabel } from "@/lib/chat/display";
import type { ConversationDto } from "@/lib/chat/types";
import { useOpenProfile } from "@/lib/profile/navigation";

export namespace ThreadStatusTypes {
  export type Props = { conversation: ConversationDto; typing: boolean };
}

export const ThreadStatus = ({ conversation, typing }: ThreadStatusTypes.Props) => {
  const openProfile = useOpenProfile();
  const also = conversation.role === "performer" ? conversation.other.alsoPerformer : undefined;
  return (
    <p className="truncate text-xs leading-tight text-ink-muted">
      {typing ? (
        "друкує…"
      ) : also ? (
        <>
          замовник ·{" "}
          <Link
            href={`/p/${encodeURIComponent(also.id)}`}
            prefetch={false}
            className="dm-also"
            onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
              event.preventDefault();
              openProfile(also.id);
            }}
          >
            {alsoLabel(also)}
            <span className="sr-only">, відкрити профіль</span>
          </Link>
        </>
      ) : (
        roleLabel(conversation)
      )}
    </p>
  );
};
