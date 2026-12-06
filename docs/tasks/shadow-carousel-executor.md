# Executor brief: тень карусели пользователей

## Goal and done criteria

Доказать и исправить обрезанную нижнюю тень активной карточки группы пользователей, не меняя карточки или сценарий выбора.

- [ ] Owning overflow/padding/box-shadow подтверждены source + real page DOM.
- [ ] Достаточное пространство в scroll viewport для тени снизу, без обрезания фокуса, лишнего внешнего scroll и скрытия навигации.
- [ ] Проверено375px и desktop/iPad, keyboard focus; CSS lint/typecheck (полный test/build делает другой исполнитель один раз).

## Inputs (all collected)

- Worktree `/private/tmp/uposhuku-draft-link-first-navigation`, branch codex/draft-link-first-navigation. Root task docs/tasks/2026-12-05-draft-library-ux.md. Создай отдельный docs/tasks/2026-12-05-group-carousel-shadow.md по template; общий index сейчас не трогай, root внесёт строку.
- Read AGENTS.md/DESIGN.md, profile styles/tailwind/motion/semantics before edits; skill impeccable/product and agent-runs ui automation if using UI.
- Source `components/maplibre/touch-sheets.tsx`, use-touch-sheets, `app/styles/short-card.css`, uiSheet. `.group-carousel` padding4px16px8px/overflow-x:auto, active shadow0 10px28px. Не считать padding8 автоматически причиной до проверки viewport. Проверить desktop group-preview карусель тоже, user говорит карта пользователей/iPad+phone.
- May change: owning carousel styles in `app/styles/short-card.css`, minimal relevant carousel component only if necessary, own shadow task doc. Do NOT touch draft/composer/storage/UI/modules, task index, package/lock, shared Sheet primitive, auth/payments/deletion/kit/deploy/budgets. Если другой owning CSS нужен, сначала сообщить root.
- Один другой исполнитель меняет draft UI/storage; не перезаписывай его work.
- Отступ выбрать по размеру тени/visible rendering, не произвольный global margin. Проверить неожиданное усиление вертикальной высоты, дублирующие padding, nav position.
- Новые карточки черновиков должны учитывать пространство под тень: сообщи root точную причину/рекомендацию для второго исполнителя, не правь его стили.

## Limits

- Model gpt-6.2-sol high, fresh context.15min/40calls. Hard timeouts120scommands,180lint,600preview. Node24 PATH `/Users/maxtodorov/.nvm/versions/node/v24.8.0/bin:$PATH`.
- Report after root cause, then final check. No same failure twice, ask root rather than loop.
- CUA only for browser/computer; no standalone headless/CDP scripts. Root пока не использует CUA. Если нужен viewport, reset после проверки. Предпочитать DOM, screenshot для подтверждения именно shadow clipping.

## Forbidden

- Commit/push/deploy/real publications/auth/real account data changes. Не переключать чужие browser drafts. No stash/reset/revert others. Never secrets.

## Verify

- No low-value CSS mirror unit test. Browser visual is necessary: current actual carousel375 anddesktop, active card shadow bottom + focused controls, all expected/extra overflow measured. Не создавать synthetic отдельную CSS demo вместо owning component; можно использовать существующую локальную страницу и её fixtures.
- Lint touched CSS + lint:ci when ready, no full suite/build concurrently with library executor. Report root browser port/fixture if blocker.

## Report

Met/not met criteria, exact cause/fix/files, browser evidence and remaining gaps. Update own task doc, no shared index. No deployment claim.
