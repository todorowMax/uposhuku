import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { avatarBackground } from "@/lib/map/avatar-style";
import { CLUSTER_IMAGE_ID, clusterFaces, personFace } from "@/lib/map/cluster-faces";
import { getPerformers, loadRealPerformers, performerSnapshotStore, setRealPerformers } from "@/lib/map/performers";
import { groupMembers, personFeatures } from "@/lib/map/placement-order";
import { NO_PORTRAIT, drawPortrait, portraitFor, withPortrait } from "@/lib/map/portrait";
import type { Performer } from "@/lib/map/types";
import { initialOf, letterAvatarUrl } from "@/lib/profile/letter-avatar";

const broken = new Set<string>();
const pending = new Map<string, Promise<void>>();
let decoded = 0;

class FakeImage {
  src = "";
  naturalWidth = 320;
  naturalHeight = 320;
  decode() {
    decoded += 1;
    return broken.has(this.src) ? Promise.reject(new Error("EncodingError")) : pending.get(this.src) ?? Promise.resolve();
  }
}
beforeAll(() => vi.stubGlobal("Image", FakeImage));
afterEach(() => {
  broken.clear();
  pending.clear();
  setRealPerformers([]);
  performerSnapshotStore.set(performerSnapshotStore.initial);
});

const person = (id: string, photo?: string): Performer => ({ id, cityId: "kyiv", lat: 50.45, lng: 30.52, online: false, tier: 2, tags: [], bio: "", works: [], photo, avatarIndex: 0, name: id, specialty: "" });

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => { resolve = done; });
  return { promise, resolve };
};

const canvas = () => ({ save: vi.fn(), restore: vi.fn(), beginPath: vi.fn(), arc: vi.fn(), clip: vi.fn(), fill: vi.fn(), fillRect: vi.fn(), drawImage: vi.fn() });
const draw = (index: number) => {
  const context = canvas();
  drawPortrait(context as unknown as CanvasRenderingContext2D, index, { x: 0, y: 0, radius: 10 });
  return context;
};

describe("портрети на карті", () => {
  it("кожне фото читається раз і зберігає номер", async () => {
    const before = decoded;
    const first = await portraitFor("/photos/once.jpg");
    expect(await portraitFor("/photos/once.jpg")).toBe(first);
    expect(first).toBeGreaterThan(NO_PORTRAIT);
    expect(decoded - before).toBe(1);
  });

  it("фото, що не прочиталось, дає силует, а не чуже обличчя", async () => {
    broken.add("/photos/broken.jpg");
    const { avatarIndex } = await withPortrait(person("me-broken", "/photos/broken.jpg"));
    expect(avatarIndex).toBe(NO_PORTRAIT);
    const context = draw(avatarIndex);
    expect(context.drawImage).not.toHaveBeenCalled();
    expect(context.fillRect).toHaveBeenCalled();
  });

  it("дає картці буквений фон, якщо браузер не завантажить фото", () => {
    const background = avatarBackground(person("Олена", "/photos/broken.jpg")).backgroundImage;
    expect(background).toContain("/photos/broken.jpg");
    expect(background).toContain(letterAvatarUrl("Олена"));
  });

  it("людина без фото отримує аватар з першою літерою імені", async () => {
    const { avatarIndex } = await withPortrait(person("Олена"));
    expect(avatarIndex).toBeGreaterThan(NO_PORTRAIT);
    expect(draw(avatarIndex).drawImage).toHaveBeenCalled();
    expect(decodeURIComponent(letterAvatarUrl("  олена"))).toContain(">О</text>");
    expect(initialOf("")).toBe("?");
  });

  it("публікує профілі після JSON, навіть коли декодування одного фото триває", async () => {
    const slow = deferred<void>();
    pending.set("/photos/slow.jpg", slow.promise);
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({
      performers: [person("me-slow", "/photos/slow.jpg")], total: 14,
    })));

    const request = loadRealPerformers();
    try {
      await vi.waitFor(() => expect(getPerformers().map(({ id }) => id)).toEqual(["me-slow"]));
      expect(performerSnapshotStore.get()).toMatchObject({ status: "ready", total: 14 });
      expect(getPerformers()[0].avatarIndex).toBe(NO_PORTRAIT);
      await request;
    } finally {
      slow.resolve();
    }
    await vi.waitFor(() => expect(getPerformers()[0].avatarIndex).toBeGreaterThan(NO_PORTRAIT));
  });

  it("зберігає останню версію відповіді, а попередні фото не повертають вилучених", async () => {
    const old = deferred<Response>();
    const oldPhoto = deferred<void>();
    pending.set("/photos/portrait-old.jpg", oldPhoto.promise);
    vi.stubGlobal("fetch", vi.fn()
      .mockResolvedValueOnce(Response.json({ performers: [
        person("same", "/photos/portrait-old.jpg"), person("removed", "/photos/portrait-old.jpg"),
      ], total: 14 }))
      .mockReturnValueOnce(old.promise)
      .mockResolvedValueOnce(Response.json({ performers: [
        { ...person("same", "/photos/portrait-new.jpg"), mapPriority: 1, lat: 41 },
      ], total: 9, offMapTags: [{ id: "branding", label: "Логотипи", count: 8 }] })));

    await loadRealPerformers();
    const delayed = loadRealPerformers();
    expect(performerSnapshotStore.get().status).toBe("refreshing");
    await loadRealPerformers();
    const newest = performerSnapshotStore.get();
    expect(newest).toMatchObject({ status: "ready", total: 9, offMapTags: [{ id: "branding", count: 8 }] });
    expect(newest.performers.map(({ id }) => id)).toEqual(["same"]);

    old.resolve(Response.json({ performers: [person("outdated")], total: 99 }));
    await delayed;
    oldPhoto.resolve();
    await vi.waitFor(() => {
      expect(performerSnapshotStore.get()).toMatchObject({ status: "ready", total: 9 });
      expect(getPerformers()).toMatchObject([{ id: "same", photo: "/photos/portrait-new.jpg", mapPriority: 1, lat: 41 }]);
      expect(getPerformers()[0].avatarIndex).toBeGreaterThan(NO_PORTRAIT);
    });
    expect(getPerformers()[0].avatarIndex).toBe(await portraitFor("/photos/portrait-new.jpg"));
  });

  it("розрізняє першу помилку, порожню відповідь, застарілий результат і відновлення", async () => {
    vi.stubGlobal("fetch", vi.fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(Response.json({ performers: [], total: 0 }))
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(Response.json({ performers: [person("recovered")] })));
    expect(performerSnapshotStore.get().status).toBe("loading");
    await loadRealPerformers();
    expect(performerSnapshotStore.get()).toMatchObject({ status: "error", hasResult: false });
    await loadRealPerformers();
    expect(performerSnapshotStore.get()).toMatchObject({ status: "ready", hasResult: true, performers: [] });
    await loadRealPerformers();
    expect(performerSnapshotStore.get()).toMatchObject({ status: "stale", hasResult: true, performers: [] });
    await loadRealPerformers();
    expect(performerSnapshotStore.get()).toMatchObject({ status: "ready", hasResult: true });
    expect(getPerformers().map(({ id }) => id)).toEqual(["recovered"]);
  });

  it("наступне опитування карти пробує невдале фото ще раз", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ performers: [person("me-retry", "/photos/retry.jpg")] })));
    broken.add("/photos/retry.jpg");
    await loadRealPerformers();
    expect(getPerformers()[0].avatarIndex).toBe(NO_PORTRAIT);

    broken.clear();
    await loadRealPerformers();
    await vi.waitFor(() => expect(getPerformers()[0].avatarIndex).toBeGreaterThan(NO_PORTRAIT));
    const [loaded] = getPerformers();
    expect(draw(loaded.avatarIndex).drawImage).toHaveBeenCalled();
  });
});

describe("картинка групи", () => {
  it("несе номер портрета понад 255: інакше група з новими фото не малюється", () => {
    const faces = personFace(2, 300) + personFace(6, 1);
    expect(clusterFaces(faces)).toEqual({ count: 2, portraits: [1, 300] });
    expect(CLUSTER_IMAGE_ID.exec(`cluster-${faces}-0`)?.[1]).toBe(faces);
  });

  it("список, верхні портрети й порядок накладання збігаються при рівному розмірі маркерів", () => {
    const people = [3, 5, 1, 4, 6, 2].map((mapPriority) => ({
      ...person(String(7 - mapPriority)), mapPriority, avatarIndex: mapPriority + 10,
    }));
    const ids = new Set(people.map(({ id }) => id));
    const list = groupMembers(people, ids);
    const features = personFeatures(people, 48);
    const overlap = [...features].sort((a, b) => b.properties.rank - a.properties.rank);
    expect(list.map(({ mapPriority }) => mapPriority)).toEqual([6, 5, 4, 3, 2, 1]);
    expect(overlap.map(({ id }) => id)).toEqual(list.map(({ id }) => id));
    expect(new Set(features.map(({ properties }) => properties.size * 48))).toEqual(new Set([29]));
    expect(clusterFaces(features.map(({ properties }) => properties.face).join("")).portraits).toEqual([16, 15, 14, 13, 12]);
  });

  it("у групі різних пріоритетів і великих номерів портретів перші п’ять у правильному порядку", () => {
    const faces = [105, 102, 100, 103, 104, 101].map((rank) => personFace(rank, rank + 4096)).join("");
    expect(clusterFaces(faces)).toEqual({ count: 6, portraits: [4201, 4200, 4199, 4198, 4197] });
    expect(CLUSTER_IMAGE_ID.exec(`cluster-${faces}-0`)?.[1]).toBe(faces);
  });

  it("порожній склад із самими запитами лишається чинним імʼям", () => {
    expect(CLUSTER_IMAGE_ID.exec("cluster--3")?.[2]).toBe("3");
  });
});
