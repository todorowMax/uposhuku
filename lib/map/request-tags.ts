import { createStore } from "@/lib/store";

export const specialistSearchInput = createStore<{ tags: readonly string[]; hasDescription: boolean }>({ tags: [], hasDescription: false });

export const setSpecialistSearchInput = (tags: readonly string[], hasDescription: boolean) => {
  const current = specialistSearchInput.get();
  if (current.hasDescription === hasDescription && tags.length === current.tags.length &&
      tags.every((tag, index) => tag === current.tags[index])) return;
  specialistSearchInput.set({ tags, hasDescription });
};
