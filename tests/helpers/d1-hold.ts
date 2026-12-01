// tests/helpers/d1-hold.ts
//
// Притримує один запис у D1 між читанням і записом, щоб перевірити гонку: перший запит, що починається з `prefix`
// (окремий чи в batch), чекає, доки тест не покличе `release`. `release` повертає справжню прив'язку.

type Held = D1PreparedStatement & { real?: D1PreparedStatement };
type Run = "run" | "all" | "raw";

export const holdFirstWrite = (db: D1Database, prefix: string) => {
  const scope = globalThis as { __TEST_D1?: D1Database };
  let reach = () => {};
  let pass = () => {};
  const reached = new Promise<void>((resolve) => (reach = resolve));
  const gate = new Promise<void>((resolve) => (pass = resolve));
  let used = false;
  const wait = async () => {
    reach();
    await gate;
  };
  const prepare = (query: string) => {
    const statement = db.prepare(query);
    if (used || !query.startsWith(prefix)) return statement;
    used = true;
    return {
      bind: (...params: unknown[]) => {
        const real = statement.bind(...params);
        const held = (method: Run) => async () => (await wait(), (real[method] as () => Promise<unknown>).call(real));
        return { real, run: held("run"), all: held("all"), raw: held("raw") };
      },
    };
  };
  const batch = async (statements: Held[]) => {
    if (statements.some((item) => item.real)) await wait();
    return db.batch(statements.map((item) => item.real ?? item));
  };
  scope.__TEST_D1 = { prepare, batch } as unknown as D1Database;
  const release = () => {
    scope.__TEST_D1 = db;
    pass();
  };
  return { reached, release };
};
