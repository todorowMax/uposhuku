import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { profileTags, projects, users } from "@/db/schema";

const auth = vi.hoisted(() => ({ user: null as { id: string; email: string; name: null } | null }));
vi.mock("@/lib/server/auth", async () => ({ ...await vi.importActual<Record<string, unknown>>("@/lib/server/auth"), getSessionUser: async () => auth.user }));
vi.mock("@/lib/server/realtime", () => ({ pushGlobal: vi.fn(), pushUser: vi.fn() }));

import { PUT } from "@/app/api/profile/route";
import { emptyProfile, emptyWork } from "@/lib/profile/types";
import { deleteAccount } from "@/lib/server/account-delete";
import { getDb } from "@/lib/server/db";
import { removeFromMap } from "@/lib/server/map-removal-repo";
import { getProfile, saveProfile } from "@/lib/server/profile-repo";
import { makeUser, useTestD1 } from "../helpers/d1";
import { jsonRequest } from "../helpers/route-fixtures";

let ctx: Awaited<ReturnType<typeof useTestD1>>;

beforeAll(async () => { ctx = await useTestD1(); });
afterAll(async () => { await ctx.close(); });

const makeProfile = async (id: string) => {
  await makeUser(ctx.db, id);
  auth.user = { id, email: `${id}@example.test`, name: null };
  return saveProfile(id, {
    ...emptyProfile("Ірина"),
    cityId: "lviv",
    specialty: "Розробниця",
    tags: ["n8n", "telegram-bot"],
    works: [{ ...emptyWork("original"), title: "Приклад роботи", tags: ["n8n"] }],
    published: true,
  });
};

const publishChange = (profile: Awaited<ReturnType<typeof makeProfile>>) => PUT(jsonRequest("PUT", {
  ...profile,
  published: true,
  name: "Оновлений профіль",
  manualTags: ["telegram-bot", "n8n", "python"],
  works: [{ ...emptyWork("racing"), title: "Нова робота" }],
}));

const beforeWrite = async <T>(run: () => Promise<T>, swap: () => Promise<unknown>) => {
  const binding = globalThis as { __TEST_D1?: D1Database };
  let wrote = false;
  binding.__TEST_D1 = new Proxy(ctx.db, {
    get: (target, key) => {
      if (key === "batch") return async (batch: D1PreparedStatement[]) => {
        binding.__TEST_D1 = target;
        wrote = true;
        await swap();
        return target.batch(batch);
      };
      const value: unknown = Reflect.get(target, key);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });
  try {
    const result = await run();
    expect(wrote).toBe(true);
    return result;
  } finally {
    binding.__TEST_D1 = ctx.db;
  }
};

describe("паралельна публікація профілю", () => {
  it("не відновлює публікацію після зняття з карти й лишає попередні теги та роботи", async () => {
    const id = "pr-race-removal";
    const original = await makeProfile(id);
    const result = await beforeWrite(() => publishChange(original), async () => {
      expect(await removeFromMap({
        userId: id, reason: "Профіль знято модерацією", adminUserId: "moderator", adminEmail: "moderator@example.test",
      })).toMatchObject({ kind: "removed" });
    });
    expect(result.status).toBe(409);
    expect(await result.json()).toEqual({
      type: "about:blank", title: "Профіль не збережено", status: 409,
      detail: "Розміщення знято модерацією. Напишіть у підтримку.", code: "map_removed",
    });
    expect(await getProfile(id)).toMatchObject({
      published: false, name: original.name, tags: original.tags, works: original.works,
    });
    const draft = await PUT(jsonRequest("PUT", { ...original, published: false, manualTags: ["telegram-bot"] }));
    expect(draft.status).toBe(200);
    expect((await getProfile(id))?.published).toBe(false);
  });

  it("не створює профіль повторно, якщо акаунт видалили після перевірки сесії", async () => {
    const id = "pr-race-deleted";
    const original = await makeProfile(id);
    const result = await beforeWrite(() => publishChange(original), async () => {
      expect(await deleteAccount(id)).toMatchObject({ kind: "deleted" });
    });
    expect(result.status).toBe(409);
    expect(await result.json()).toEqual({
      type: "about:blank", title: "Профіль не збережено", status: 409,
      detail: "Цей акаунт уже видалено.", code: "account_deleted",
    });
    expect(await getProfile(id)).toBeNull();
    expect(await getDb().select().from(profileTags).where(eq(profileTags.userId, id))).toEqual([]);
    expect(await getDb().select().from(projects).where(eq(projects.userId, id))).toEqual([]);
    expect((await getDb().select().from(users).where(eq(users.id, id)))[0]?.deletedAt).not.toBeNull();
  });

  it("дозволяє власнику приховати опублікований профіль", async () => {
    const id = "pr-hide";
    const original = await makeProfile(id);
    expect(original.published).toBe(true);
    const result = await PUT(jsonRequest("PUT", { ...original, published: false }));
    expect(result.status).toBe(200);
    expect((await getProfile(id))?.published).toBe(false);
  });
});
