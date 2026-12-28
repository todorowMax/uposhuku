import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { requestField, TestRequestComposer } from "../helpers/draft-link-composer";
import { authFlowStore } from "@/lib/auth/client";

it("показує публікацію одразу й дозволяє її від трьох символів без крайніх пробілів", () => {
  vi.useFakeTimers();
  render(<TestRequestComposer />);
  const field = requestField();
  fireEvent.focus(field);
  act(() => { vi.advanceTimersByTime(1100); });
  const publish = () => screen.getByRole<HTMLButtonElement>("button", { name: "Увійти й опублікувати запит" });
  expect(publish().disabled).toBe(true);
  for (const [value, disabled] of [["  аб  ", true], ["абв", false], ["аб", true], ["", true]] as const) {
    fireEvent.change(field, { target: { value } });
    expect(publish().disabled).toBe(disabled);
  }
  expect(authFlowStore.get()).toBeNull();
});
