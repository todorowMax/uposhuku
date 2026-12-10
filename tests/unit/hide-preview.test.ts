import { describe, expect, it } from "vitest";
import { HIDDEN_MESSAGE_TEXT, HIDDEN_RESPONSE_TEXT, hidePreviewsForCustomer } from "@/lib/chat/hide-preview";
import type { ConversationDto } from "@/lib/chat/types";

const conversation = (role: "customer" | "performer", kind: "text" | "system") =>
  ({ role, lastMessage: { text: "Мій номер 099", kind }, lastHumanMessage: { text: "Мій номер 099", kind: "text" } }) as unknown as ConversationDto;

describe("превʼю розмов для замовника без номера", () => {
  it("відгук (системний рядок) і звичайне повідомлення мають різний нейтральний текст", () => {
    const [response] = hidePreviewsForCustomer([conversation("customer", "system")]);
    expect(response.lastMessage?.text).toBe(HIDDEN_RESPONSE_TEXT);
    expect(response.lastHumanMessage?.text).toBe(HIDDEN_MESSAGE_TEXT);
  });

  it("розмови, де людина виконавець, не чіпає", () => {
    const [mine] = hidePreviewsForCustomer([conversation("performer", "text")]);
    expect(mine.lastMessage?.text).toBe("Мій номер 099");
  });
});
