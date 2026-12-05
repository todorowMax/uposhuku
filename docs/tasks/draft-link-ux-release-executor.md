# Executor brief: release build and preview

## Goal and done criteria

Подготовить PR7 к выпуску по [release task](2026-12-05-draft-link-ux-release.md): установка deps именно в checkout, production build/budget и запущенный OpenNext preview с доступными local synthetic draft links.

## Inputs (all collected)

- Worktree /private/tmp/uposhuku-draft-link-ux, branchcodex/draft-link-ux, commit007781e; release разрешён только основному агенту.
- Exact doc: docs/tasks/2026-12-05-draft-link-ux-release.md; исходная задача и feature doc requests.
- Read CF-4/CF-5, skills wrangler/cloudflare при применении. Текущий node_modules — CoW copy, не symlink; для CF-5 выполнить npm install --no-audit --no-fund именно здесь, Node24 PATH /Users/maxtodorov/.nvm/versions/node/v24.8.0/bin.
- May change: generated build/cache/local D1, собственный release report /tmp или docs/tasks report. Runtime/lock/package/config/rules не менять. Если install меняет tracked package-lock — сообщить, не включать в release; main рассматривает только generated/необходимые platform изменения.
- Уже созданные local fixtures .cache/local-draft-link-fixtures.json, users/requests=0. Только локальные capability, не читать реальные secret artifacts. Полный suite дважды превысил300s, targeted77/lint/typecheck green; не повторять full без новой причины. CI Linux после merge будет authoritative full run.
- Выполнить npm run cf:build, npm run budget. Запустить npm run cf:preview на свободном порту3047 или3048 (поддерживаемые флаги из installed CLI help), только local bindings. Main проверит UI через CUA, ты не управляешь браузером.
- Проверь read-only public resolve synthetic token и dynamic route200 в preview; API output только короткий статус/payloadбез приватных данных, никаких реальных публикаций/пользователей.

## Limits

- Model: унаследованный gpt-6.2-sol high. Time20min, до25tool calls. install/build hard timeout600s, отдельные скрипты120s, preview runtime1200s. Не блокируй один tool wait дольше60s, yield/poll.
- Progress после install, build и preview ready. Вторая одинаковая ошибка — остановка с точным blocker, не импровизировать сменой runtime.

## Forbidden

- Никаких commit/push/merge/deploy, remoteDB/миграций, secrets/env, runtime/phone/auth/payment/kit modifications. Нельзя обходить checks или ослаблять функции ради smoke.
- Никаких замен/удалений чужих файлов или processes. Не выполнять git destructive операции.

## Verify and report

- Exact команды, exitcodes, budget, preview URL/port/PID or session id, synthetic links artifact, неожиданные tracked changes, Not verified. Main делает review и production smoke.

## Уточнение после budget failure

- Разрешено исправить JS budget только внутри draft-link feature (те же компоненты/helpers). Не поднимать budgets/package/config и не менять UX, local backup/guards/auth/consent. Сначала измерить, какие eager imports выросли; предпочтительно lazy-load DraftLinkNotice (только когда нужна) и убрать ненужный payload общих helpers, если измерение подтвердит. Не добавлять асинхронных гонок ради размера.
- До правки кратко сообщить выбранный подход. После: scoped hooks/unit, lint/typecheck, cf:build/budget, финальный preview. Runtime changes uncommitted; main review/commit/push/merge.
- Новый лимит20min/25calls для этого исправления. Full suite опять не запускать, CI gate после merge проверит всё. Не трогать main task docs/index/production data.
