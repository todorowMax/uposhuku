// PLAYWRIGHT_PATH=... node tools/first-visit-smoke.mjs <local port>
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";
import { prepare } from "./first-visit-check.mjs";

const port = Number(process.argv[2]);
if (!Number.isInteger(port) || port <= 1024 || port > 65535) throw new Error("Specify a local port");
const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || "playwright");
const logo = "Потрібен дизайн логотипа для кав’ярні";
const noMatch = "Потрібна автоматизація Zapier";

const checkTarget = async (target) => {
  await target.waitFor();
  await target.click({ trial: true });
  const reachable = await target.evaluate((element) => {
    const box = element.getBoundingClientRect();
    return [0.1, 0.5, 0.9].every((part) => element.contains(document.elementFromPoint(box.x + box.width * part, box.y + box.height / 2)));
  });
  assert(reachable, "Control is covered or outside the viewport");
};

const check = async (browser, [width, height, webgl = true]) => {
  let posts = 0;
  let loads = 0;
  const errors = [];
  const events = [];
  const { page, context } = await prepare(browser, {
    width, height, webgl,
    api: (path, request) => {
      if (path === "/api/requests" && request.method === "POST") posts++;
      if (path === "/api/k/e") events.push(...JSON.parse(request.postData).events);
      if (path === "/api/map/performers" && ++loads === 1 && width === 768) return { status: 503 };
    },
  });
  try {
    page.setDefaultTimeout(12000);
    page.on("pageerror", (error) => errors.push(error.name));
    if (width === 1440) {
      await page.route(/\/(world|region)(-compact)?\.webp/, async (route) => {
        await delay(10000);
        await route.continue().catch(() => undefined);
      });
    }
    const button = (name) => page.getByRole("button", { name, exact: typeof name === "string" });
    const field = page.getByRole("textbox", { name: "Що потрібно створити?" });
    const links = page.getByRole("link", { name: /Переглянути профіль/ });
    const ids = () => links.evaluateAll((elements) => elements.map((item) => item.getAttribute("href")));
    await page.goto("http://127.0.0.1:" + port + "/?internal=1", { waitUntil: "domcontentloaded", timeout: 25000 });
    if (width === 768) await button("Спробувати ще раз").click();
    await checkTarget(button(/Список · 7/));
    const [list, filters, input] = await Promise.all([button(/Список · 7/), button("Фільтри"), field].map((item) => item.boundingBox()));
    assert(Math.abs(list.y - filters.y) <= 1, "The list action must share the filter row");
    assert(list.x + list.width <= filters.x && list.y > input.y + input.height, "Actions must not overlap");
    if (width === 375) await checkTarget(button(/Дизайн/));
    assert.equal(await page.evaluate(() => document.body.scrollWidth), width);
    if (!webgl) {
      await page.getByRole("region", { name: "Статистика використання" }).waitFor();
      await delay(350);
      await checkTarget(button("Повторити"));
      await checkTarget(button("Переглянути список"));
      await checkTarget(button(/^Як це працює/));
      if (height === 812) await button("Не треба").click();
    }
    await field.fill(noMatch);
    await button("Список · 0").waitFor();
    await delay(450);
    await checkTarget(button("Увійти й опублікувати запит"));
    await field.press("Enter");
    await page.getByText("За цими умовами збігів немає", { exact: true }).waitFor();
    assert.deepEqual(await ids(), []);
    if (width === 1440) assert.equal(await page.evaluate(() => Boolean(window.visitMarks.map)), false);
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => document.activeElement?.id === "request");
    await field.fill(logo);
    await field.press("Enter");
    await links.first().waitFor();
    assert.deepEqual(await ids(), ["/p/me-local0"]);
    const dialog = page.getByRole("dialog");
    assert(await dialog.evaluate((node) => node.scrollWidth <= node.clientWidth));
    await page.keyboard.press("Tab");
    assert(await page.evaluate(() => {
      const active = document.activeElement;
      const style = getComputedStyle(active);
      return active.matches(":focus-visible") && (style.outlineStyle !== "none" || style.boxShadow !== "none");
    }));
    if (width === 1440) {
      await page.waitForFunction(() => window.visitMarks.map, null, { timeout: 25000 });
      assert.deepEqual(await ids(), ["/p/me-local0"]);
      const actions = events.filter((event) => event.name === "results_list_opened" ||
        (event.name === "search_results_shown" && event.props.origin === "explicit"));
      assert.deepEqual(actions.map((event) => event.props.count ?? event.name), [0, "results_list_opened", 1, "results_list_opened"]);
      assert(!JSON.stringify(events).includes(logo));
    }
    await page.goBack({ waitUntil: "commit" });
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await field.inputValue(), logo);
    assert.deepEqual(errors, []);
    assert.equal(posts, 0);
    console.log(JSON.stringify({ width, height, webgl, posts, loads, errors }));
  } finally {
    await context.close();
  }
};

const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  for (const size of [[375, 667, false], [375, 812, false], [768, 900], [1440, 900]]) await check(browser, size);
} finally {
  await browser.close();
}
