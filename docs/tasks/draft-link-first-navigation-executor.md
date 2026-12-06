# Executor brief: boolean layout flag

## Goal and done criteria

Устранить сломанную сетку composer в состоянии предупреждения до reload. Task: /private/tmp/uposhuku-draft-link-first-navigation/docs/tasks/2026-12-05-draft-link-first-navigation.md.

## Inputs (all collected)

- Isolated worktree /private/tmp/uposhuku-draft-link-first-navigation, codex/draft-link-first-navigation от production91dc238. Прежние worktrees не менять.
- Доказательство main в Chrome prod: showNotice = ... || shownConflict || ... возвращает строку replace; hasTray тоже строка, data-tray=replace. CSS .composer[data-tray=true] не применяется: grid input/actions, поле76.77px приформе720px. Reloadбезincoming меняетshowNoticeнаbooltrue, grid tray/input/actions, поле694px. Авторизация не обязательна, хотя screenshot владельца был signed-in.
- Решение main: Boolean(...) вокруг выражения showNotice (или столь же минимальная явная boolean-normalization на этой owning границе). CSS imports/стили/guards/backup/data/auth/publish не менять.
- Read AGENTS.md, feature requests doc/rule, applicable profile components/react-logic/testing. Existing UI reused; нового surface/motion/copy нет.
- May change: components/composer/request-composer.tsx; related tests/hooks/draft-link-composer-switch.test.tsx и при необходимости existing helper только для signed fixture. Собственные task docs/краткий report. Не менять другие runtime files, lock/package/budgets/config/kit, env, данные production.
- Новый regression должен создать настоящий conflict через existing harness и проверить form[data-tray="true"] и grid-relevant flags без применения нового текста. Рассмотреть table-driven conflict reasons replace/storage/busy/files/copies, если это достижимо existing scenarios; не писать зеркальный тест одного Boolean. Нужен кейс с session.status=user, чтобы скрепка тоже рендерилась (upload не выполнять). Матрица minimal, ≤~5tests, сохранить edit/guards behaviour.

## Limits

- Cheapest fit model: gpt-6.2-sol high. Time15min, ≤20tool calls. Commands hardtimeout:120s scripts,600s cf:build/install. Every wait≤60s yield/poll.
- Сначала добавить regression и прогнать до fix: он обязан упасть на data-tray=replace; затем fix и проверки. Сообщить после red proof, после green/checks.
- Установить deps в этом checkout npm install --no-audit --no-fund Node24 PATH=/Users/maxtodorov/.nvm/versions/node/v24.8.0/bin:$PATH. Не использовать shared symlink. При изменении package-lock сообщить, не коммитить.
- Run related hooktests, npm run lint:ci, npm run typecheck. Если Next types отсутствуют — next typegen, generatednext-env diff не включать. cf:build + budget обязательны (предыдущий /draft-request запас79Б). После сборки и проверок запустить полный npm test -- --maxWorkers=2 с hardtimeout600s (без параллельной сборки). Причина: DONE-1 и новый regression, прошлый лимит300s был меньше базового CI5мин41с. Общий лимит увеличен до25min; повторять full без новой причины не нужно.
- Для browser main подготовить local synthetic draft links через existing tools/local-draft-link-fixtures.ts --local и запуск OpenNext preview3048 с local bindings после cf:build; если лимит — чётко сообщить. Никаких env/secretfiles и реальных user records.

## Forbidden

- Commit/push/PR/merge/deploy/remoteDB, UI/browser действия, публикация заявок, auth/phone/payment/deletion изменения.
- Рефакторить форму или CSS ради визуального сходства. Исправляется только доказанный flag.

## Verify and report

- Exact failing/passing test evidence, modified paths, lint/typecheck/build/budget exits, preview URL/session/PID и local fixture artifact, not verified. Main review и browser.
