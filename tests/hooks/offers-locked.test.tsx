import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OffersLocked } from "@/components/requests/offers-locked";

vi.mock("@/lib/phone/client", () => ({ askPhone: vi.fn() }));
afterEach(cleanup);

describe("заглушки відгуків без номера", () => {
  it("малює картки за кількістю відгуків (не більше трьох), без тексту й кнопок усередині", () => {
    const { container } = render(<OffersLocked count={5} />);
    const ghosts = container.querySelectorAll(".offer-ghost");
    expect(ghosts).toHaveLength(3);
    for (const ghost of ghosts) {
      expect(ghost.textContent).toBe("");
      expect(ghost.querySelector("button, a, input")).toBeNull();
    }
  });

  it("без відгуків заглушок немає, лишається заклик підтвердити номер", () => {
    const { container, getByRole } = render(<OffersLocked count={0} />);
    expect(container.querySelectorAll(".offer-ghost")).toHaveLength(0);
    expect(getByRole("button", { name: "Підтвердити номер" })).toBeTruthy();
  });
});
