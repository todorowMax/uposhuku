// Замість `.open-next/worker.js`, який створює лише `npm run cf:build` (псевдонім у vitest.config.mts):
// так тести імпортують worker/index.ts без збірки. Відповідь тест задає сам через vi.spyOn.

const openNextStub = {
  fetch: async (_request: Request, _env: CloudflareEnv, _ctx: ExecutionContext): Promise<Response> => new Response(null, { status: 404 }),
};

export default openNextStub;
