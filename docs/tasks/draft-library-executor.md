# Executor brief: нижняя библиотека черновиков

## Goal and done criteria

Воплотить принятый макет: новая ссылка сразу открывает текст и сохраняет прежний; выбор сохранённых текстов внизу, без обычного старый/новый блока наверху.

- [ ] Надёжная коллекция current + N, миграция старого current/previous, autosave обычного ввода, параметры сохраняются.
- [ ] Повтор ссылки возвращает правки, текущий первым, выбор сохраняет старый и открывает выбранный, reload восстанавливает список.
- [ ] Телефон общий Sheet, iPad/desktop нижняя лента с горизонтальным scroll и стрелками; trigger только при альтернативах.
- [ ] Не терять текст при storage error/limit/stale tab; auth/publish/files guards сохранены; clear после публикации удаляет только отправленный черновик.
- [ ] Тесты red/green, lint:ci/typecheck, полный test, cf:build/budget, browser-ready fixtures.

## Inputs (all collected)

- Worktree: `/private/tmp/uposhuku-draft-link-first-navigation`, branch `codex/draft-link-first-navigation`, HEAD d08c057. Production base91dc238, tinyfix уже в этом worktree/PR8. Main checkout старее и с чужими изменениями, не трогать его runtime.
- Task: `docs/tasks/2026-12-05-draft-library-ux.md`, flow brief и решения там обязательны. Макет: `/Users/maxtodorov/.codex/visualizations/2026/12/05/01a247ca-7eba-7281-b807-956e4f102158/draft-switcher.html`. Это образец UX, не источник кода.
- Прочитать AGENTS.md, DESIGN.md, docs/features/requests.md и релевантные `.claude/rules/profile/*` до правок. Переиспользовать Button/Sheet, tokens, icons и общий carousel pattern из `components/maplibre/touch-sheets.tsx`; не копировать страницу целиком.
- Owning source: `lib/requests/draft.ts`, `draft-link-client.ts`, `draft-link-resolve.ts`, `draft-link-merge.ts`, `draft-lifecycle.ts`; `components/composer/use-draft-link-import.ts`, `request-composer.tsx`, `draft-link-notice.tsx`; auth caller contract `components/auth/use-auth-panel.ts`; resolve repo `lib/server/request-draft-link-repo.ts`.
- Limits decided:20 items,256KiB envelope, без тихого удаления; storage failure прекращает замену текущего текста, короткое сообщение. Existing key vm:request-draft migrate atomically current+previous. Валидация старого malformed значения не допускает overwrite.
- Идентичность: local draftId; sourceId публичный opaque id строки requestDraftLinks вернуть через уже защищённый resolve (select id, JSON result), не сохранять bearer token/hash в браузер. Повтор sourceId открывает отредактированную запись. Старые entries безsourceId не дублировать по точному snapshot.
- Хранить meta remote/fromLink/imported/pending/attemptId для конкретного id. Сохранить публичные sync loadDraft/saveDraft/clearDraft callers или минимально адаптировать call sites без изменения правил авторизации/публикации. save обычного текста тоже должен возвращать ошибку при невозможности сохранить до ухода/переключения.
- Tabs: перед мутацией перечитать storage, работать по id/revision, не глобальному stale active id. Storage event обновляет список и блокирует устаревшую запись/свитч, не затирает несохранённый editor. Зафиксировать точные гарантии; одновременную запись нельзя объявлять безопасной без теста/механизма.
- Files: существующий блок переключения при файлах/upload/pending сохранить. Не менять R2 TTL/prune/auth ради макета. В текущей первой версии блокирует и новая ссылка при файлах; короткое actionable сообщение допустимо. Никакой автоматической публикации по ссылке.
- Обычная верхняя подсказка максимум одна серая строка, ошибки остаются краткими и только когда нужны. Фразы UA, docs RU, commits UA.
- Новые поверхности только по flow brief, no stacked sheets. Низ над доком, учитывать safe-area/keyboard; стрелки + scroll, current первым. Lazy load chooser, без regressions JS budget. `/draft-request`1,669,921 limit1,670,000, не повышать лимиты. Удаление прежней notice/conflict UI может освободить JS; тяжелый выбор отложить.
- May change: owning request draft/composer modules, necessary resolve repo/route/types, new draft UI/styles, relevant tests/docs feature+DESIGN. Не править `app/styles/short-card.css`, `touch-sheets.tsx` и shadow doc: там работает другой исполнитель. Не менять core sharedSheet если не требуется flow safety; сообщить root прежде чем править общий primitive.
- Do not touch: auth policy, payments, deletion, migrations, wrangler/deploy, kit subtree, package deps/lockfile, unrelated refactors/budgets.

## Limits

- Model: gpt-6.2-sol high (fresh context).
- Time:45min, максимум110 tool calls; на лимите остановиться с точным статусом.
- Hard command timeouts через perl alarm: обычные120s, lint/types180s, full tests600s, build600s, preview600s. Node24 PATH `/Users/maxtodorov/.nvm/versions/node/v24.8.0/bin:$PATH`. Не повторять full suite без новой причины; не concurrent full tests+build.
- Progress: сообщить архитектуру перед кодом, после первого green related tests, после итоговых checks. Дважды та же ошибка или дорогое неподтверждённое решение: сообщить root, не зацикливаться.

## Forbidden

- Не commit/push/merge/deploy, не публиковать реальные requests/posts, не менять реальные browser drafts/auth/settings.
- Не печатать secrets/user data. Test fixtures synthetic local only. UI только CUA, никакого headless Playwright/AppleScript; read agent-runs ui-automation перед кликами. Browser checks root выполнит после твоих checks, не трогать общий viewport без согласования.
- Другие сессии sharing worktree: не stash/reset/revert/перезапись чужих файлов.

## Verify (as text, not screenshots)

- Unit migration invalid/capacity/failure/publish removal/source repeat/stale tabs; hook link auto-import, ordinary autosave, edit repeat, A/B/C switch+reload, busy/files/auth and rapid resolution cancellation. Meaningful new regression prove red without implementation once.
- lint:ci + typecheck + related suites then full suite + OpenNext build + budget; report EVERY route number, no extra default opt-ins/fields or unexpected publish calls.
- Provide local preview commands/port fixtures, no request publication needed for browser smoke. Root browser tests375/desktop + focus and screenshot on mismatch. Use existing local D1 fixtures script when possible.
- Update task doc Items/status/evidence, Not verified and own lessons. Не отмечать done пока root review/browser не завершены.

## Report format

Result по каждому criterion; changed files, unexpected extras, checks counts/route bytes, Not verified, limitations, time/calls, mistakes. Сначала короткий итог, детали в task doc.
