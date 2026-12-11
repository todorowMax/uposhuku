import { describe, expect, it } from "vitest";
import { nextLift } from "@/lib/maplibre/status-lift";

describe("nextLift", () => {
  it("піднімає сторінку, коли весь верхній рядок полотна на Землі", () => {
    expect(nextLift(false, [true, true, true], [true, true, true])).toBe(true);
  });

  it("не піднімає, поки хоч у куті верхнього рядка космос", () => {
    expect(nextLift(false, [false, true, true], [true, true, true])).toBe(false);
  });

  it("лишає піднятою, поки космос лише в самому верхньому рядку (запас від блимання)", () => {
    expect(nextLift(true, [false, true, true], [true, true, true])).toBe(true);
  });

  it("опускає, коли космос дійшов до нижчого рядка", () => {
    expect(nextLift(true, [false, false, true], [false, true, true])).toBe(false);
  });
});
