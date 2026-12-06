const recoveryPath = "/vidnovlennia";
const cachePath = "/vidnovlennia/cache";
const recoveryPaths = new Set(["/", "/draft-request", "/api/auth/google/callback"]);
const privateHeaders = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "strict-origin",
  "X-Robots-Tag": "noindex",
};

// The page needs to work even when the application and its stylesheets are unavailable.
const html = `<!doctype html>
<html lang="uk">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Відновлення доступу · Findlyfy</title>
  <style>
    :root {
      color-scheme: light;
      --deep: #03090d;
      --ocean: #00364a;
      --surface: #dce7e4;
      --ink: #102d37;
      --ink-muted: #46646e;
      --brand-solid: #cf4519;
      --brand-solid-hover: #b93c14;
      --brand-ink: #ffffff;
      --radius: .875rem;
      --radius-window: 1.5rem;
    }
    * { box-sizing: border-box; }
    body {
      display: grid;
      min-height: 100vh;
      min-height: 100svh;
      place-items: center;
      margin: 0;
      padding: 1rem;
      background: radial-gradient(ellipse at 50% 100%, var(--ocean), transparent 70%), var(--deep);
      color: var(--ink);
      font: 1rem/1.5 system-ui, sans-serif;
    }
    main {
      width: min(100%, 34rem);
      padding: 1.5rem;
      border-radius: var(--radius-window);
      background: var(--surface);
      text-align: center;
    }
    h1 { margin: 0; font-size: 1.5rem; line-height: 1.25; }
    p { margin: .75rem 0 0; color: var(--ink-muted); }
    .actions { display: flex; flex-direction: column; gap: .75rem; margin-top: 1.5rem; }
    .action {
      display: grid;
      width: 100%;
      min-height: 2.75rem;
      place-items: center;
      padding: .5rem 1rem;
      border: 1px solid var(--ink-muted);
      border-radius: var(--radius);
      background: transparent;
      color: var(--ink);
      cursor: pointer;
      font: inherit;
      font-weight: 650;
      text-decoration: none;
    }
    .primary { border-color: transparent; background: var(--brand-solid); color: var(--brand-ink); }
    .primary:hover { background: var(--brand-solid-hover); }
    button:hover { border-color: var(--ink); background: var(--brand-ink); }
    .action:focus-visible { outline: 2px solid var(--ink); outline-offset: 3px; }
    @media (min-width: 40rem) {
      main { padding: 2rem; }
      .actions { flex-direction: row; justify-content: center; }
      .action { width: auto; }
    }
  </style>
</head>
<body>
  <main>
    <h1>Не вдалося відкрити Findlyfy</h1>
    <p>Спробуйте відкрити карту ще раз. Якщо помилка повториться, очистьте кеш і відкрийте карту.</p>
    <div class="actions">
      <a class="action primary" href="/">На головну</a>
      <form method="post" action="${cachePath}">
        <button class="action" type="submit">Очистити кеш і відкрити карту</button>
      </form>
    </div>
  </main>
</body>
</html>`;

const isHtmlNavigation = (request: Request, url: URL): boolean => {
  if (request.method !== "GET" || !recoveryPaths.has(url.pathname)) return false;

  const headers = request.headers;
  const mode = headers.get("sec-fetch-mode");
  const destination = headers.get("sec-fetch-dest");
  const purpose = `${headers.get("sec-purpose") ?? ""} ${headers.get("purpose") ?? ""}`;
  if (
    (mode !== null && mode !== "navigate") ||
    (destination !== null && destination !== "document") ||
    /\b(?:prefetch|prerender)\b/i.test(purpose) ||
    headers.has("rsc") ||
    headers.has("next-router-prefetch") ||
    headers.has("next-router-segment-prefetch") ||
    headers.has("x-middleware-prefetch") ||
    url.searchParams.has("_rsc")
  ) return false;

  return (headers.get("accept") ?? "").split(",").some((range) => {
    const [mediaType, ...parameters] = range.toLowerCase().split(";");
    return mediaType.trim() === "text/html" && !parameters.some((parameter) => /^\s*q\s*=\s*0(?:\.0*)?\s*$/.test(parameter));
  });
};

const recoveryPage = (status: 200 | 503, head = false, ray?: string | null): Response => {
  const headers = new Headers({
    ...privateHeaders,
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    "X-Content-Type-Options": "nosniff",
  });
  if (status === 503) headers.set("Retry-After", "5");
  // Cloudflare may set its own cf-ray on the outer response.
  if (ray) headers.set("X-Findlyfy-Upstream-Ray", ray);
  return new Response(head ? null : html, { status, headers });
};

const clearCache = (request: Request, sameOrigin: string): Response => {
  if (request.method !== "POST") {
    return new Response(null, { status: 405, headers: { ...privateHeaders, Allow: "POST" } });
  }
  if (request.headers.get("origin") !== sameOrigin) {
    return new Response(null, { status: 403, headers: privateHeaders });
  }
  return new Response(null, {
    status: 303,
    headers: { ...privateHeaders, Location: "/", "Clear-Site-Data": '"cache"' },
  });
};

export default {
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === cachePath) return clearCache(request, url.origin);
    if (url.pathname === recoveryPath && (request.method === "GET" || request.method === "HEAD")) {
      return recoveryPage(200, request.method === "HEAD");
    }

    const recover = isHtmlNavigation(request, url);
    let response: Response;
    try {
      // Return OAuth redirects to the browser along with their Set-Cookie headers.
      response = await fetch(request, { redirect: "manual" });
    } catch (error) {
      if (recover) return recoveryPage(503);
      throw error;
    }
    if (recover && response.status === 503) {
      return recoveryPage(503, false, response.headers.get("cf-ray"));
    }
    return response;
  },
} satisfies ExportedHandler;
