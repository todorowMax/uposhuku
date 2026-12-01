// lib/server/deal-revision.ts
//
// Ревізія рядка угоди: усі записи змінених угод перевіряють `updated_at`, прочитаний разом з угодою.

/** Мітка нового запису завжди більша за стару, навіть у ту саму мілісекунду: інакше перевірка updated_at нічого б не ловила. */
export const stampAfter = (row: { updatedAt: number }, now: number) => Math.max(now, row.updatedAt + 1);
