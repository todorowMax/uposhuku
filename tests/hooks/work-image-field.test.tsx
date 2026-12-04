import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WorkImageField } from "@/components/profile/work-image-field";

const compress = vi.hoisted(() => vi.fn());
vi.mock("@/components/icons", () => ({ Plus: () => null, Loader2: () => null, Trash2: () => null }));
vi.mock("@/lib/images/compress", () => ({ compressWorkImageDataUrl: compress }));
vi.mock("@/lib/images/decode", () => ({ isImageFile: async (file: File) => file.type.startsWith("image/") }));

afterEach(() => {
  cleanup();
  compress.mockReset();
});

const file = (type: string) => new File(["x"], "a", { type });
const input = (container: HTMLElement) => container.querySelector("input[type=file]") as HTMLInputElement;

describe("WorkImageField", () => {
  it("без картинки: кнопка «Додати», вибір файлу віддає стиснутий data URL", async () => {
    compress.mockResolvedValue("data:image/webp;base64,AAAA");
    const onChange = vi.fn();
    const { container } = render(<WorkImageField id="i" value="" title="Сайт" onChange={onChange} />);
    expect(screen.getByRole("button", { name: /Додати картинку/ })).toBeTruthy();
    expect(screen.queryByText("Прибрати")).toBeNull();
    fireEvent.change(input(container), { target: { files: [file("image/png")] } });
    await waitFor(() => expect(onChange).toHaveBeenCalledWith("data:image/webp;base64,AAAA"));
  });

  it("з картинкою: показує її, пропонує замінити й прибрати", () => {
    const onChange = vi.fn();
    render(<WorkImageField id="i" value="/api/uploads/photos/u/1.webp" title="Сайт" onChange={onChange} />);
    expect(screen.getByRole("img", { name: /Сайт/ }).getAttribute("src")).toBe("/api/uploads/photos/u/1.webp");
    expect(screen.getByRole("button", { name: /Замінити картинку/ })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Прибрати/ }));
    expect(onChange).toHaveBeenCalledWith("");
  });

  it("не картинка: показує помилку й нічого не змінює", async () => {
    const onChange = vi.fn();
    const { container } = render(<WorkImageField id="i" value="" title="" onChange={onChange} />);
    fireEvent.change(input(container), { target: { files: [file("application/pdf")] } });
    expect((await screen.findByRole("alert")).textContent).toContain("Це не схоже на картинку");
    expect(onChange).not.toHaveBeenCalled();
    expect(compress).not.toHaveBeenCalled();
  });
});
