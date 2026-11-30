// components/chat/inbox/parts/form-bookmark.tsx
//
// Закладка збоку чату: форму умов закрили, не надіславши. Клік відкриває ту саму форму з уже введеним.

import { FileText } from "lucide-react";
import { Button } from "@/components/ui/button";

export const FormBookmark = ({ onOpen }: { onOpen: () => void }) => (
  <Button variant="bare" onClick={onOpen} aria-label="Умови: продовжити" title="Продовжити фіксувати умови" className="chat-bookmark">
    <FileText aria-hidden className="size-4" strokeWidth={2} />
    <span>Умови</span>
  </Button>
);
