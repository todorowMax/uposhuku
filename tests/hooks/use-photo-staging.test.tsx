import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const client = vi.hoisted(() => ({ uploadChatPhoto: vi.fn() }));
const images = vi.hoisted(() => ({ compressForChat: vi.fn() }));
vi.mock("@/lib/chat/client", () => client);
vi.mock("@/lib/images/compress", () => images);

import { usePhotoStaging } from "@/components/chat/inbox/use-photo-staging";

const files = (...list: File[]) => list as unknown as FileList;
const shot = new File(["x"], "shot.png", { type: "image/png" });
let finish: (blob: Blob) => void;
const flush = () => act(async () => {
  for (let turn = 0; turn < 4; turn++) await Promise.resolve();
});

beforeEach(() => {
  let counter = 0;
  URL.createObjectURL = vi.fn(() => `blob:${counter++}`);
  URL.revokeObjectURL = vi.fn();
  client.uploadChatPhoto.mockReset();
  client.uploadChatPhoto.mockResolvedValue({ id: "att_1", url: "/a" });
  images.compressForChat.mockReset();
  images.compressForChat.mockImplementation(() => new Promise<Blob>((resolve) => (finish = resolve)));
});

describe("usePhotoStaging", () => {
  it("фото видно й надсилати ще не можна вже під час стиснення; потім превʼю з результату", async () => {
    const { result } = renderHook(() => usePhotoStaging("c1"));
    act(() => void result.current.addFiles(files(shot)));
    expect(result.current.photos).toHaveLength(1);
    expect(result.current.uploading).toBe(true);
    await act(async () => finish(new Blob(["w"], { type: "image/webp" })));
    await flush();
    expect(result.current.photos[0]).toMatchObject({ preview: "blob:1", id: "att_1" });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:0");
    expect(result.current.uploading).toBe(false);
  });

  it("прибране під час стиснення не вантажиться", async () => {
    const { result } = renderHook(() => usePhotoStaging("c1"));
    act(() => void result.current.addFiles(files(shot)));
    act(() => result.current.removePhoto(result.current.photos[0].tempId));
    await act(async () => finish(new Blob(["w"], { type: "image/webp" })));
    await flush();
    expect(result.current.photos).toEqual([]);
    expect(client.uploadChatPhoto).not.toHaveBeenCalled();
  });
});
