import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PlacementGrantFields } from "@/components/admin/placement-grant-fields";
import type { AdminPlacementPerson } from "@/lib/server/admin-placement-repo";

vi.mock("@/lib/admin/placement-client", () => ({ savePlacementGrant: vi.fn() }));

const person = { id: "u1", eligible: true, missing: [], grantTier: null, grantId: null, published: true } as unknown as AdminPlacementPerson;

afterEach(cleanup);

describe("видача розміщення в адмінці", () => {
  it("пояснює, чому «Зберегти» неактивна, і вмикає її після причини та коду", () => {
    render(<PlacementGrantFields person={person} onSaved={() => undefined} />);
    fireEvent.click(screen.getByRole("button", { name: "Видати розміщення" }));
    const save = screen.getByRole("button", { name: "Зберегти" });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/причина від 10 символів/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Причина"), { target: { value: "Тест видачі розміщення" } });
    expect(screen.getByText("Код автентифікатора: 6 цифр.")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Код автентифікатора"), { target: { value: "123456" } });
    expect((save as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByText(/Код автентифікатора: 6 цифр/)).toBeNull();
  });
});
