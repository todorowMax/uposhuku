import { afterEach, expect, it, vi } from "vitest";
import { sendLoginCode } from "@/lib/server/mail";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("sends the existing text and a Ukrainian HTML version with the same login code", async () => {
  vi.stubEnv("DEPLOY_ENV", "production");
  vi.stubEnv("RESEND_API_KEY", "fixture-key");
  const fetchMail = vi.fn(async (_url: string, _init: RequestInit) => new Response("{}"));
  vi.stubGlobal("fetch", fetchMail);
  const recipient = "login@example.invalid";

  await sendLoginCode(recipient, "012345");

  expect(fetchMail).toHaveBeenCalledTimes(1);
  const payload = JSON.parse(String(fetchMail.mock.calls[0][1].body));
  expect(payload).toMatchObject({
    to: [recipient],
    subject: "Код входу: 012345",
    text: "Ваш код для входу у Findlyfy: 012345\n\nВін діє 10 хвилин. Якщо ви не просили код, просто проігноруйте цей лист.",
    html: expect.stringContaining(">012345<"),
  });
  expect(payload.html).toContain('lang="uk"');
  expect(payload.html).toContain("10 хвилин");
  expect(payload.html).not.toContain(recipient);
  expect(payload.html).not.toMatch(/<(?:a|img)\b|(?:href|src)\s*=/i);
});
