// Пошук підрядка без урахування регістра для кирилиці. SQLite `like` і `lower()` знають лише ASCII, тож «слав» не знайде «Слава».
// Замість цього шукаємо кілька варіантів написання одного терміна: як ввели, малими, великими, з великої літери, кожне слово з великої.

import { or, sql, type SQL } from "drizzle-orm";

const escapeLike = (value: string) => value.replace(/[\\%_]/g, (char) => `\\${char}`);
const capitalize = (word: string) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();

export const searchVariants = (term: string): string[] => {
  const lower = term.toLowerCase();
  return [...new Set([term, lower, term.toUpperCase(), capitalize(lower), lower.split(" ").map(capitalize).join(" ")])];
};

/** Умова «хоч одна колонка містить термін у якомусь із варіантів регістру»; `%` і `_` у терміні вважаються звичайними символами. */
export const containsAny = (columns: SQL[], term: string): SQL | undefined =>
  or(...columns.flatMap((column) => searchVariants(term).map((variant) => sql`${column} like ${`%${escapeLike(variant)}%`} escape '\\'`)));
