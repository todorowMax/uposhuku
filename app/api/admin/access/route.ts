import { eq } from "drizzle-orm";
import { adminInvites, adminVerifiedSessions, users } from "@/db/schema";
import { isValidEmail, normalizeEmail } from "@/lib/auth/config";
import { problem, readJson } from "@/lib/api/problem";
import { getAdmin, isAdminOwner } from "@/lib/server/admin";
import { checkSecondFactor } from "@/lib/server/admin-money";
import { getDb } from "@/lib/server/db";
import { mailMode, sendAdminNotice } from "@/lib/server/mail";

const headers = { "cache-control": "no-store, private" };
const owner = async () => { const admin = await getAdmin(); return admin && isAdminOwner(admin) ? admin : null; };
export const GET = async () => {
  if (!(await owner())) return problem(404, "Не знайдено");
  return Response.json({ invites: await getDb().select().from(adminInvites) }, { headers });
};
const notify = async (email: string, action: "add" | "remove"): Promise<boolean> => {
  if (mailMode() !== "resend") return false;
  const subject = action === "add" ? "Доступ до адмінки Findlyfy" : "Доступ до адмінки Findlyfy відкликано";
  const text = action === "add"
    ? "Вам надано доступ до адмінки Findlyfy. Попросіть власника надіслати адресу входу окремо. Для першого входу увійдіть за цією поштою і підключіть автентифікатор."
    : "Ваш доступ до адмінки Findlyfy відкликано.";
  try { await sendAdminNotice([email], subject, text); return true; }
  catch { return false; }
};
export const POST = async (request: Request) => {
  if (request.headers.get("origin") !== new URL(request.url).origin || !request.headers.get("content-type")?.startsWith("application/json")) return problem(403, "Запит відхилено");
  const admin = await owner();
  if (!admin) return problem(404, "Не знайдено");
  const body = await readJson(request);
  const email = normalizeEmail(typeof body?.email === "string" ? body.email : "");
  if (!isValidEmail(email) || (body?.action !== "add" && body?.action !== "remove")) return problem(400, "Перевірте адресу й дію");
  const factor = await checkSecondFactor({ adminId: admin.id, code: body.code });
  if (!factor.ok) return problem(factor.status, factor.title, factor.detail);
  const db = getDb();
  if (body.action === "add") {
    await db.insert(adminInvites).values({ email, id: crypto.randomUUID(), createdBy: admin.id, createdAt: Date.now() }).onConflictDoNothing();
  } else {
    await db.delete(adminInvites).where(eq(adminInvites.email, email));
    const [user] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (user) await db.delete(adminVerifiedSessions).where(eq(adminVerifiedSessions.userId, user.id));
  }
  const notificationSent = await notify(email, body.action);
  return Response.json({ ok: true, notificationSent }, { headers });
};
