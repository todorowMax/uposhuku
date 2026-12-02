import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const session = vi.hoisted(() => ({ admin: false }));
vi.mock("@/lib/server/admin", () => ({
  getAdmin: async () => session.admin ? { id: "operator", email: "operator@example.com", name: "Оператор" } : null,
}));
vi.mock("@/lib/server/realtime", () => ({ pushUser: vi.fn() }));
vi.mock("@/lib/server/notify", () => ({ notifyLater: vi.fn() }));

import { POST as REPLY } from "@/app/api/admin/team/inbox/[id]/messages/route";
import { GET as GET_PHOTO } from "@/app/api/admin/team/inbox/[id]/attachments/[attachmentId]/route";
import { addMessage, getOrCreateConversation, listConversations, listMessages } from "@/lib/server/chat-repo";
import { notifyLater } from "@/lib/server/notify";
import { pushUser } from "@/lib/server/realtime";
import { getTeamThread, listTeamMessageActors, listTeamThreads } from "@/lib/server/team-chat-repo";
import { makeUser, useTestD1 } from "../helpers/d1";
import { ctxOf, jsonRequest, publishProfile } from "../helpers/route-fixtures";

let d1: Awaited<ReturnType<typeof useTestD1>>;
let teamId: string;
let privateId: string;
let deletedId: string;

const reply = (id: string, text = "Вітаємо від команди") => REPLY(jsonRequest("POST", { text }), ctxOf({ id }));

beforeAll(async () => {
  d1 = await useTestD1();
  for (const id of ["operator", "customer", "managed", "regular", "former-customer"]) await makeUser(d1.db, id);
  await publishProfile("managed", { published: false });
  await publishProfile("regular");
  await d1.db.prepare("insert into managed_performers (user_id, tier, created_at) values (?, 2, 0)").bind("managed").run();
  teamId = (await getOrCreateConversation("customer", "me-managed", "managed")).id;
  privateId = (await getOrCreateConversation("customer", "me-regular", "regular")).id;
  deletedId = (await getOrCreateConversation("former-customer", "me-managed", "managed")).id;
  await d1.db.prepare("update users set deleted_at = 1000 where id = ?").bind("former-customer").run();
});

afterAll(async () => { await d1?.close(); });
beforeEach(() => {
  session.admin = true;
  vi.clearAllMocks();
});

describe("вхідні команди Findlyfy", () => {
  it("лишає приховані профілі команди в адмінці та не читає сторонніх розмов", async () => {
    const inbox = await listTeamThreads({ userId: "managed", page: 1 });
    expect(inbox.rows.map((row) => row.conversation.id)).toEqual(expect.arrayContaining([teamId, deletedId]));
    expect(await getTeamThread(privateId)).toBeNull();
    expect((await listTeamThreads({ userId: "regular", page: 1 })).rows).toEqual([]);
    const customerInbox = await listConversations("customer");
    expect(customerInbox.find((item) => item.id === teamId)?.other.managed).toBe(true);
    expect(customerInbox.find((item) => item.id === privateId)?.other.managed).toBeUndefined();
    expect((await reply(privateId)).status).toBe(404);
    expect((await GET_PHOTO(new Request("https://example.com/photo"), ctxOf({ id: privateId, attachmentId: "photo" }))).status).toBe(404);
  });

  it("відмовляє гостю й не надсилає відповідь видаленому замовнику", async () => {
    expect((await reply(deletedId)).status).toBe(409);
    session.admin = false;
    expect((await reply(teamId)).status).toBe(404);
    expect(await listMessages(teamId)).toEqual([]);
  });

  it("доставляє відповідь команди й реєструє адміністратора без видачі його ID замовнику", async () => {
    await addMessage(teamId, "customer", "Добрий день");
    expect((await getTeamThread(teamId))?.lastSender).toBe("customer");
    const response = await reply(teamId, "  Готові обговорити.  ");
    expect(response.status).toBe(201);
    const message = (await listMessages(teamId)).find((item) => item.teamReply);
    expect(message).toMatchObject({ from: "performer", text: "Готові обговорити.", teamReply: true });
    expect(JSON.stringify(message)).not.toContain("operator");
    expect(await listTeamMessageActors(teamId, [message?.id ?? ""])).toEqual(new Map([[message?.id, "operator"]]));
    expect(pushUser).toHaveBeenCalledWith("customer", { t: "message", conversationId: teamId });
    expect(notifyLater).toHaveBeenCalledWith("customer", expect.objectContaining({ html: "Нове повідомлення від <b>Команда Findlyfy</b>" }));
  });
});
