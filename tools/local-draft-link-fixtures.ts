// Local-only fixtures. Never invokes a Worker, admin endpoint, or remote D1.
// Node 24: node --import tsx tools/local-draft-link-fixtures.ts --local
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, realpathSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { sha256Hex } from "../kit/telemetry/core";
import { newId } from "../lib/ids";
import { createDraftLinkSchema, DRAFT_LINK_TTL_MS } from "../lib/requests/draft-link";

const root = realpathSync(process.cwd());
if (process.argv.slice(2).join(" ") !== "--local") throw new Error("Pass only --local; remote use is forbidden.");
if (!existsSync(resolve(root, ".git")) || existsSync(resolve(root, ".git/HEAD"))) throw new Error("Run only inside an isolated git worktree.");
if (+process.versions.node.split(".")[0] < 24) throw new Error("Node 24 required.");
for (const name of [".dev.vars", ".dev.vars.development", ".env", ".env.local", ".env.development"]) {
  if (existsSync(resolve(root, name))) throw new Error("Fixture setup requires a worktree without environment/credential files.");
}
const wrangler = resolve(root, "node_modules/wrangler/bin/wrangler.js");
const env = { ...process.env, CI: "true", WRANGLER_SEND_METRICS: "false" };
const run = (args: string[]) => {
  const result = spawnSync(process.execPath, [wrangler, ...args, "--local", "--env", "development"], {
    cwd: root, env, encoding: "utf8", timeout: 120_000,
  });
  if (result.error || result.status !== 0) throw new Error(result.error?.message ?? result.stderr + result.stdout);
  return result.stdout;
};
const query = (command: string) => JSON.parse(run(["d1", "execute", "DB", "--command", command, "--json"])) as { results: Record<string, unknown>[] }[];
const countDomainRows = () => query("SELECT (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM requests) AS requests")[0].results;
const quote = (value: string) => `'${value.replace(/'/g, "''")}'`;

const main = async () => {
run(["d1", "migrations", "apply", "DB"]);
const before = countDomainRows();
const now = Date.now();
const inputs = [
  {
    name: "uiux-source-local-only-unknown-geography",
    text: "Шукаю UI/UX-дизайнера для роботи над мобільним застосунком. Потрібен досвід дизайну мобільних інтерфейсів і портфоліо.",
    tagIds: ["ui-ux-design", "mobile-app"], budget: null, deadline: null, deadlineDate: null, cityId: null,
  },
  {
    name: "synthetic-budget-cap-kyiv",
    text: "Синтетичний приклад для локальної перевірки: потрібен UI/UX-дизайн мобільного застосунку в Києві. Бюджет до 25 000 ₴.",
    tagIds: ["ui-ux-design", "mobile-app"], budget: 25_000, deadline: null, deadlineDate: null, cityId: "kyiv",
  },
];
const fixtures = [];
for (const { name, ...input } of inputs) {
  const checked = createDraftLinkSchema(new Date(now)).parse(input);
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  const token = Buffer.from(bytes).toString("base64url");
  const id = newId("rdl");
  const hash = await sha256Hex(token);
  const expiresAt = now + DRAFT_LINK_TTL_MS;
  query("INSERT INTO request_draft_links(id,token_hash,draft_json,created_by_user_id,created_at,expires_at) VALUES(" +
    [quote(id), quote(hash), quote(JSON.stringify({ v: 1, input: checked })), "NULL", now, expiresAt].join(",") + ")");
  fixtures.push({ name, id, url: `http://localhost:3031/draft-request#${token}`, expiresAt, input: checked });
}
const after = countDomainRows();
if (JSON.stringify(before) !== JSON.stringify(after)) throw new Error("Unexpected account/request mutation.");
const rows = query(`SELECT id, created_by_user_id FROM request_draft_links WHERE id IN (${fixtures.map((item) => quote(item.id)).join(",")})`)[0].results;
if (rows.length !== 2 || rows.some((row) => row.created_by_user_id !== null)) throw new Error("Fixture rows differ from expected capability-only records.");
mkdirSync(resolve(root, ".cache"), { recursive: true });
const path = resolve(root, ".cache/local-draft-link-fixtures.json");
writeFileSync(path, JSON.stringify({ localOnly: true, seededDirectly: true, adminFlowExercised: false, before, after, fixtures }, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ path, before, after, fixtures }, null, 2));

};
void main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
