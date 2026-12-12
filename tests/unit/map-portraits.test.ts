import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { CLUSTER_IMAGE_ID, clusterFaces, personFace } from "@/lib/map/cluster-faces";
import { getPerformers, loadRealPerformers, setRealPerformers } from "@/lib/map/performers";
import { groupMembers, personFeatures } from "@/lib/map/placement-order";
import { NO_PORTRAIT, drawPortrait, portraitFor, withPortrait } from "@/lib/map/portrait";
import type { Performer } from "@/lib/map/types";
import { initialOf, letterAvatarUrl } from "@/lib/profile/letter-avatar";

const broken = new Set<string>();
let decoded = 0;

class FakeImage {
  src = "";
  naturalWidth = 320;
  naturalHeight = 320;
  decode() {
    decoded += 1;
    return broken.has(this.src) ? Promise.reject(new Error("EncodingError")) : Promise.resolve();
  }
}
beforeAll(() => vi.stubGlobal("Image", FakeImage));
afterEach(() => {
  broken.clear();
  setRealPerformers([]);
});

const person = (id: string, photo?: string): Performer => ({ id, cityId: "kyiv", lat: 50.45, lng: 30.52, online: false, tier: 2, tags: [], bio: "", works: [], photo, avatarIndex: 0, name: id, specialty: "" });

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

  it("людина без фото отримує аватар з першою літерою імені", async () => {
    const { avatarIndex } = await withPortrait(person("Олена"));
    expect(avatarIndex).toBeGreaterThan(NO_PORTRAIT);
    expect(draw(avatarIndex).drawImage).toHaveBeenCalled();
    expect(decodeURIComponent(letterAvatarUrl("  олена"))).toContain(">О</text>");
    expect(initialOf("")).toBe("?");
  });

  it("наступне опитування карти пробує невдале фото ще раз", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ performers: [person("me-retry", "/photos/retry.jpg")] })));
    broken.add("/photos/retry.jpg");
    await loadRealPerformers();
    expect(getPerformers()[0].avatarIndex).toBe(NO_PORTRAIT);

    broken.clear();
    await loadRealPerformers();
    const [loaded] = getPerformers();
    expect(loaded.avatarIndex).toBeGreaterThan(NO_PORTRAIT);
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
