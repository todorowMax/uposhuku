import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StagesEditor, type StagesEditorTypes } from "@/components/deals/stages-editor";

// Анімовані іконки питають про зменшений рух, а в jsdom matchMedia немає.
beforeEach(() => vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const Harness = () => {
  const [custom, setCustom] = useState<StagesEditorTypes.Edit[] | null>(null);
  const stages = custom ? custom.map((stage) => ({ title: stage.title, amount: Number(stage.amount), days: Number(stage.days) })) : [{ title: "Робота", amount: 10000, days: 12 }];
  return <StagesEditor method="direct" stages={stages} amount={10000} days={12} custom={custom} onCustom={setCustom} />;
};

const checked = (name: RegExp) => screen.getByRole("radio", { name }).getAttribute("aria-checked");

describe("StagesEditor: видно, як ділиться оплата", () => {
  it("одразу вибрано «Одним платежем»", () => {
    render(<Harness />);
    expect(checked(/Одним платежем/)).toBe("true");
    expect(checked(/30\/70/)).toBe("false");
  });

  it("вибір переходить на «30/70» і назад", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("radio", { name: /30\/70/ }));
    expect(checked(/30\/70/)).toBe("true");
    expect(checked(/Одним платежем/)).toBe("false");
    fireEvent.click(screen.getByRole("radio", { name: /Одним платежем/ }));
    expect(checked(/Одним платежем/)).toBe("true");
  });

  it("після ручної зміни суми жоден швидкий вибір не позначено", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("radio", { name: /30\/70/ }));
    fireEvent.change(screen.getByLabelText("Сума етапу 1"), { target: { value: "5000" } });
    expect(checked(/30\/70/)).toBe("false");
    expect(checked(/Одним платежем/)).toBe("false");
  });
});
