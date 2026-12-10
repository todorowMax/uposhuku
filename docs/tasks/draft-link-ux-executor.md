# Executor brief: draft-link UX

## Goal and done criteria

Устранить ложный конфликт той же заявки и сделать обычное открытие ссылки понятным. Полные критерии: [task](2026-12-05-draft-link-ux.md).

## Inputs (all collected)

- Task document: /private/tmp/uposhuku-draft-link-ux/docs/tasks/2026-12-05-draft-link-ux.md.
- Source: isolated worktree /private/tmp/uposhuku-draft-link-ux, branch codex/draft-link-ux, base origin/production6686b71. Other worktrees are reference only.
- Main browser proof: первый resolve заполняет форму; повтор той же ссылки показывает конфликт, «Спробувати застосувати» ничего не меняет. 375px нет overflow. Client useDraftLinkImport.isDirty/hasStoredDraft блокируют сохранённую идентичную копию.
- Read AGENTS.md, feature requests doc/rule, DESIGN.md, applicable profile architecture/components/react-logic/forms/i18n/semantics/testing. Use humanizer for UA text. Use impeccable product register and context loader before UI edits; primary already declared skill use.
- Values: пустая форма заполняется автоматически; одинаковая неизменённая заявка не конфликтует. Действительно другой/отредактированный текст не стирать. Короткая обычная подсказка «Перевірте опис і опублікуйте запит.» вместо термина «Підготовлена чернетка». Без новых surface/модалок/CSS/анимации. Исправить противоречивые metadata/sr-only title/loading strings только в этом draft-link пути при необходимости.
- Conflict choice: если нужен replace, он только явный и только для безопасной формы, с возможностью восстановить прежнее содержимое; pending/auth/files guards не ослаблять. «Спробувати застосувати» не оставлять no-op. Можно использовать текущую inline notice для ясного выбора и возврата сохранённого текста. Не путать одинаковый текст с равенством всей заявки: tags/budget/date/city/channel/files тоже важны, dirty tags не терять.
- May change: components/composer/use-draft-link-import.ts, draft-link-notice.tsx, минимальная wiring request-composer.tsx, lib/requests/draft*.ts helpers, draft-link entry/page metadata, связанные unit/hooks тесты, docs/features/requests.md и собственные task docs/index. Не трогать другие features, auth/phone/payment/deletion, kit, env, flags, migration, production data.
- Do not use реальную capability/текст клиента в committed fixtures. Только явно синтетические examples. Не публиковать реальные requests.

## Limits

- Model: gpt-6.2-sol high, fresh context (fork none), main agent plans/reviews.
- Time: 25 minutes, максимум 35 tool calls. Скрипты до 120s, full suite 300s, hard timeout через perl alarm; долгие процессы yield и poll. При лимите остановиться с отчётом.
- Progress: сообщить после выбора минимального подхода, затем после реализации, затем результатов проверок. Если неожиданная архитектура делает scope больше 10 runtime/test files — обсудить с main до расширения.
- Если node_modules нет, можно symlink /private/tmp/uposhuku-request-draft-links/node_modules (не env). Никаких credential/env files.

## Forbidden

- Commit, push, PR/merge/deploy, remote migrations/SQL, source social sending/publication. Основная сессия делает git шаги.
- Изменять чужие uncommitted files или другие worktrees. Не ослаблять auth/phone/channel-consent и не auto-submit.
- Печатать credentials, capabilities или private user data.

## Verify (as text, not screenshots)

- Lint, typecheck, unit/hooks. Новый regression test должен упасть на исходном коде: безопасная temporary copy/restore только своих изменений, не git checkout/reset; документировать команду/результат. Полный suite при 300s достаточном времени; если лимит/infra — чётко сообщить.
- Cases: empty import, identical stored/live repeat, changed tags/params conflict, safe explicit replace/restore если реализовано, pending/auth/files blocked, input changed during fetch, expired/retry lifecycle, localStorage failure.
- Оставить инструкцию старта локальной формы и fixture tool для browser review main. Не управлять UI самому.

## Report format

- Result per criterion с evidence и exact commands. Changed paths, unexpected defaults/extras, not verified, время и шаги, ошибки для Lessons. Diff остаётся uncommitted.
