// Run against local production builds. Set PLAYWRIGHT_PATH to the installed Playwright module.
// PLAYWRIGHT_PATH=... node tools/first-visit-check.mjs 3531 3532
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const { chromium } = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || "playwright");

export const data = {
  total: 20,
  offMapTags: [],
  performers: ["branding", "wordpress", "figma", "react", "python", "seo", "illustration"].map((tag, index) => ({
    id: "me-local" + index, name: "Профіль " + (index + 1), tags: [tag], specialty: tag, cityId: "kyiv", online: index === 0,
    tier: 2, lat: 50.45 + index * 0.06, lng: 30.52, bio: "Тестова анкета", avatarIndex: 0, works: [], mapPriority: 7 - index,
  })),
};

export const prepare = async (browser, { width = 375, height = 812, throttle = false, webgl = true, api = () => undefined } = {}) => {
  const mobile = width < 768;
  const context = await browser.newContext({
    viewport: { width, height }, locale: "uk-UA", isMobile: mobile, hasTouch: mobile, deviceScaleFactor: mobile ? 2 : 1,
  });
  const page = await context.newPage();
  const client = await context.newCDPSession(page);
  await client.send("Network.enable");
  if (throttle) {
    await client.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await client.send("Network.emulateNetworkConditions", {
      offline: false, latency: 100, downloadThroughput: 500000, uploadThroughput: 125000, connectionType: "cellular4g",
    });
  }
  // CDP intercepts only the synthetic API. Playwright routing would also turn off the HTTP cache for warm runs.
  await client.send("Fetch.enable", { patterns: [{ urlPattern: "*/api/*" }] });
  client.on("Fetch.requestPaused", async ({ requestId, request }) => {
    const path = new URL(request.url).pathname;
    const override = await api(path, request);
    const json = override?.json ?? (path === "/api/map/performers" ? data : { user: null });
    await client.send("Fetch.fulfillRequest", {
      requestId, responseCode: override?.status ?? 200,
      responseHeaders: [{ name: "content-type", value: "application/json" }],
      body: Buffer.from(JSON.stringify(json)).toString("base64"),
    }).catch(() => undefined);
  });
  if (!webgl) await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (kind, ...args) {
      return kind === "webgl2" ? null : getContext.call(this, kind, ...args);
    };
  });
  await page.addInitScript(() => {
    const marks = {};
    window.visitMarks = marks;
    new MutationObserver(() => {
      const flags = document.documentElement.dataset;
      if (flags.chromeReady) marks.chrome ??= Math.round(performance.now());
      if (flags.mapReady) marks.map ??= Math.round(performance.now());
      if (flags.mapUnsupported) marks.unsupported ??= Math.round(performance.now());
    }).observe(document, { attributes: true, subtree: true, attributeFilter: ["data-chrome-ready", "data-map-ready", "data-map-unsupported"] });
    const check = () => {
      const field = document.getElementById("request");
      if (field && field.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && !field.matches(":disabled")) {
        marks.visible ??= Math.round(performance.now());
      }
      if (document.body?.innerText.includes("7 із 20")) marks.data ??= Math.round(performance.now());
      if ((!marks.visible || !marks.data) && performance.now() < 15000) requestAnimationFrame(check);
    };
    requestAnimationFrame(check);
  });
  return { context, page, client };
};

const measure = async (page, port) => {
  await page.goto("http://127.0.0.1:" + port + "/?internal=1", { waitUntil: "commit", timeout: 20000 });
  await page.waitForFunction(() => window.visitMarks?.visible, null, { timeout: 18000 });
  const field = page.getByRole("textbox", { name: "Що потрібно створити?" });
  const start = await page.evaluate(() => performance.now());
  await field.fill("Л", { timeout: 5000 });
  await page.waitForFunction(() => document.getElementById("request")?.value === "Л", null, { timeout: 2000 });
  const accepted = await page.evaluate(() => Math.round(performance.now()));
  await field.fill("");
  await field.blur();
  await delay(Math.max(0, 13000 - accepted));
  return page.evaluate(({ accepted, start }) => {
    const all = performance.getEntriesByType("resource").filter((r) => r.responseEnd <= 13000);
    const bytes = (pattern) => all.filter((r) => pattern.test(r.name)).reduce((count, r) => count + r.transferSize, 0);
    return {
      ttfb: Math.round(performance.getEntriesByType("navigation")[0].responseStart), ...window.visitMarks,
      accepted, action: Math.round(accepted - start), bytes: bytes(/./), js: bytes(/\.js(\?|$)/),
      textures: bytes(/\/(world|region)[^/]*\.webp/), jsFiles: all.filter((r) => r.name.endsWith(".js")).length,
      json: Math.round(all.find((r) => r.name.endsWith("/api/map/performers"))?.responseEnd ?? 0),
    };
  }, { accepted, start });
};

const measurePair = async (browser, port, index) => {
  const desktop = process.env.DESKTOP_ONLY === "1" || index === 5;
  const { page, context } = await prepare(browser, desktop ? { width: 1440, height: 900 } : { throttle: true });
  for (const warm of index < 3 && !process.env.COLD_ONLY ? [false, true] : [false]) {
    const info = { port, index, desktop, warm };
    try {
      console.log(JSON.stringify({ ...info, ...await measure(page, port) }));
    } catch (error) {
      console.log(JSON.stringify({ ...info, failure: error.message.split("\n")[0] }));
    }
  }
  await context.close();
};

const run = async () => {
  const ports = process.argv.slice(2).map(Number);
  if (!ports.length || !ports.every((port) => Number.isInteger(port) && port > 1024 && port <= 65535)) throw new Error("Specify local ports");
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    console.log(JSON.stringify({ chrome: browser.version() }));
    for (let index = 0; index < Number(process.env.RUNS ?? 6); index++) {
      for (const port of index % 2 ? ports.slice().reverse() : ports) await measurePair(browser, port, index);
    }
  } finally {
    await browser.close();
  }
};

if (import.meta.url === pathToFileURL(process.argv[1]).href) await run();
