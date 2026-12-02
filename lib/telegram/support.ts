import {
  claimSupportTopic, claimSupportUpdate, closeSupport, findSupportTicket, findSupportTopic,
  finishSupportTopic, finishSupportUpdate, startSupport,
} from "@/lib/server/telegram-support-repo";
import { logServer } from "@/lib/telemetry/log";
import { callTelegram, sendMessage, TelegramError } from "./api";
import { telegramSupportConfig } from "./config";
import { escapeHtml, SUPPORT_TEXTS } from "./texts";
import type { TgChat, TgMessage } from "./types";

const MAX_TEXT_LENGTH = 4096;

type SupportConfig = NonNullable<ReturnType<typeof telegramSupportConfig>>;
type Ticket = NonNullable<Awaited<ReturnType<typeof findSupportTicket>>>;
interface Action {
  config: SupportConfig;
  text: string;
  updateId: number;
}

const reportFailure = (error: unknown) => {
  logServer({
    level: "warn",
    event: "telegram_support_failed",
    message: "Telegram support action failed",
    detail: error instanceof TelegramError ? { method: error.method, code: error.code } : undefined,
  });
};

const isPrivateForum = (chat: TgChat) =>
  chat.type === "supergroup" && chat.is_forum === true && !chat.username && !chat.active_usernames?.length;

const checkPrivateForum = async (groupChatId: number) => {
  const chat = await callTelegram<TgChat>("getChat", { chat_id: groupChatId });
  if (chat.id !== groupChatId || !isPrivateForum(chat)) throw new Error("Telegram support forum is unavailable");
};

const addressedToBot = (target: string | undefined, username: string | null) =>
  !target || target.toLowerCase() === username?.toLowerCase();

const isCancel = (text: string, username: string | null) => {
  const match = /^\/cancel(?:@(\w+))?$/i.exec(text);
  return Boolean(match && addressedToBot(match[1], username));
};

const isSupportStart = (text: string, username: string | null) => {
  const match = /^\/(support|start)(?:@(\w+))?(?:\s+(support))?$/i.exec(text);
  return Boolean(match && addressedToBot(match[2], username) && (match[1].toLowerCase() === "start") === Boolean(match[3]));
};

const bestEffort = (promise: Promise<unknown>) => promise.catch(reportFailure);

const resolveTopic = async (ticket: Ticket) => {
  const lease = await claimSupportTopic(ticket.id);
  if (lease === null) {
    // Перший текст з іншого вебхука вже створює тему. Даємо йому завершити запит.
    for (let attempt = 0; attempt < 20; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 250));
      const current = await findSupportTicket(ticket.userChatId, ticket.groupChatId);
      if (current?.id !== ticket.id) return;
      if (current.threadId !== null) return current.threadId;
      if (current.creatingUntil === null) break;
    }
    throw new Error("Telegram support topic is pending");
  }

  try {
    const topic = await callTelegram<{ message_thread_id: number }>("createForumTopic", {
      chat_id: ticket.groupChatId,
      name: SUPPORT_TEXTS.topic(ticket.id),
    });
    if (!Number.isSafeInteger(topic.message_thread_id) || topic.message_thread_id <= 1) throw new Error("Invalid Telegram support topic");
    return (await finishSupportTopic(ticket.id, lease, topic.message_thread_id))?.threadId;
  } catch (error) {
    await finishSupportTopic(ticket.id, lease, null);
    throw error;
  }
};

const closeTopic = (chatId: number, threadId: number) =>
  callTelegram("closeForumTopic", { chat_id: chatId, message_thread_id: threadId });

const userAction = async (message: TgMessage, { text, config, updateId }: Action, ticket: Ticket | undefined) => {
  if (isSupportStart(text, config.username)) {
    await startSupport({ userChatId: message.chat.id, groupChatId: config.chatId, startMessageId: message.message_id, updateId });
    await sendMessage(message.chat.id, SUPPORT_TEXTS.prompt);
    return;
  }
  if (!ticket || message.message_id <= ticket.startMessageId) return;
  if (isCancel(text, config.username)) {
    if (await closeSupport(ticket.id, updateId)) {
      if (ticket.threadId !== null) await bestEffort(closeTopic(config.chatId, ticket.threadId));
      await bestEffort(sendMessage(message.chat.id, ticket.threadId === null ? SUPPORT_TEXTS.cancelled : SUPPORT_TEXTS.closed));
    }
    return;
  }
  if (text.length > MAX_TEXT_LENGTH) {
    await bestEffort(sendMessage(message.chat.id, SUPPORT_TEXTS.tooLong));
    return;
  }
  await checkPrivateForum(config.chatId);
  const threadId = ticket.threadId ?? await resolveTopic(ticket);
  if (threadId == null) return;
  await sendMessage(config.chatId, escapeHtml(text), { threadId });
  if (ticket.threadId === null) await bestEffort(sendMessage(message.chat.id, SUPPORT_TEXTS.received));
};

const operatorAction = async ({ text, config, updateId }: Action, threadId: number) => {
  const ticket = await findSupportTopic(config.chatId, threadId);
  if (!ticket) return;
  await checkPrivateForum(config.chatId);
  const close = /^\/close(?:@(\w+))?$/i.exec(text);
  if (close && addressedToBot(close[1], config.username)) {
    // Спочатку вимикаємо маршрут у D1. Повтор цього вебхука може закінчити закриття теми.
    if (ticket.closedByUpdate !== updateId && !(await closeSupport(ticket.id, updateId))) return;
    await closeTopic(config.chatId, threadId);
    await bestEffort(sendMessage(ticket.userChatId, SUPPORT_TEXTS.closed));
    return;
  }
  if (ticket.closedByUpdate !== null || text.startsWith("/")) return;
  if (text.length > MAX_TEXT_LENGTH) {
    await bestEffort(sendMessage(config.chatId, SUPPORT_TEXTS.tooLong, { threadId }));
    return;
  }
  try {
    await sendMessage(ticket.userChatId, escapeHtml(text));
  } catch (error) {
    if (!(error instanceof TelegramError && error.blocked)) throw error;
    await bestEffort(sendMessage(config.chatId, SUPPORT_TEXTS.unreachable, { threadId }));
  }
};

const isOperatorTopic = (message: TgMessage, config: SupportConfig, senderId: number) =>
  message.chat.id === config.chatId && isPrivateForum(message.chat) && config.operatorIds.has(senderId)
  && message.is_topic_message === true && Number.isSafeInteger(message.message_thread_id) && (message.message_thread_id ?? 0) > 1;

/** true — оновлення належить підтримці, далі не обробляємо його як команду бота. */
export const handleSupportMessage = async (message: TgMessage, updateId: number): Promise<boolean> => {
  const config = telegramSupportConfig();
  const text = message.text?.trim();
  const sender = message.from;
  if (!config || !text || !sender || sender.is_bot || message.sender_chat) return false;
  const threadId = message.message_thread_id;
  const customer = message.chat.type === "private" && message.chat.id === sender.id;
  if (!customer && !isOperatorTopic(message, config, sender.id)) return false;
  let ticket: Ticket | undefined;
  if (customer && !isSupportStart(text, config.username)) {
    if (text.startsWith("/") && !isCancel(text, config.username)) return false;
    ticket = await findSupportTicket(message.chat.id, config.chatId);
    if (!ticket) return false;
  }

  const claim = await claimSupportUpdate(updateId);
  if (claim === null) return true;
  try {
    const action = { text, config, updateId };
    if (customer) await userAction(message, action, ticket);
    else if (threadId !== undefined) await operatorAction(action, threadId);
  } catch (error) {
    reportFailure(error);
    await finishSupportUpdate(updateId, claim, false);
    throw new Error("Telegram support delivery failed");
  }
  await finishSupportUpdate(updateId, claim, true);
  return true;
};
