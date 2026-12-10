// lib/chat/hide-preview.ts
//
// Замовник без підтвердженого номера не читає відгуки й листування (lib/server/permissions.ts), тож і в списку розмов текст
// останніх повідомлень йому не показуємо: лишається нейтральний рядок. Виконавця й розмови, де людина виконавець, не чіпаємо.

import type { ChatMessageDto, ConversationDto } from "./types";

export const HIDDEN_PREVIEW_TEXT = "Новий відгук";

const hide = (message: ChatMessageDto | null): ChatMessageDto | null => (message ? { ...message, text: HIDDEN_PREVIEW_TEXT, attachments: undefined } : null);

/** Підміняє текст превʼю (і прибирає вкладення) у розмовах, де людина замовник. */
export const hidePreviewsForCustomer = (list: ConversationDto[]): ConversationDto[] =>
  list.map((item) => (item.role === "customer" ? { ...item, lastMessage: hide(item.lastMessage), lastHumanMessage: hide(item.lastHumanMessage) } : item));
