# Favicon с белой подложкой: production

- Created: 2026-12-05
- Project / repo: uposhuku
- Final status: in progress
- Next step / owner: Codex — добавить белый круг в SVG, проверить и опубликовать через production.

## Goal

Сделать SVG favicon читаемым на тёмных вкладках: использовать белый круг, как в существующем ICO. Макс явно разрешил исправление и публикацию этого изменения в production 05.12.

## Done criteria

- [ ] SVG содержит белую круглую подложку; графика знака сохранена.
- [ ] Lint, typecheck, unit/hooks tests и production build проходят; визуальный и HTTP smoke выполнены.
- [ ] В production опубликованы только favicon и сопутствующие документы; живой SVG и его ссылка проверены.

## Items

| # | Item / files / check / risk | Status | Evidence |
| --- | --- | --- | --- |
| 1 | Сверить upstream, отделить чужие изменения | done | base 3269c91: development и production; отдельный worktree /private/tmp/uposhuku-favicon-production, codex/favicon-white-background |
| 2 | app/icon.svg, docs/features/seo.md; белый круг, сохранить paths; риск изменения логотипа | done | circle 100/100/r100 #fff перед графикой; XML parse; удаление нового circle даёт исходный SVG побайтно; ревью исполнителя пройдено |
| 3 | npm install, lint/typecheck/test/build/preview, visual smoke; риск ограничений окружения | in progress | lint:ci, typecheck, cf:build и budget exit 0; SVG в Chrome при 1800 и 375 px; render 16/32/64 на светлом/тёмном; preview: SVG и главная 200, каталог 200 после локальных миграций, неизвестный профиль 404; suite повторён с maxWorkers=2 после таймаутов |
| 4 | PR → production merge, дождаться CI/deploy и проверить HTTP; риск включить чужие изменения | todo | production получает только merge; разрешение пользователя на этот batch есть |

## Decisions

- Белый круг, а не новый логотип. ICO и Apple PNG уже с белой подложкой, их не перегенерировать.
- URL /icon.svg сохраняется; Next обновит content hash ссылки после build. Решение об оформлении перенести в docs/features/seo.md.

## Executor brief

- Inputs: этот документ, app/icon.svg, app/favicon.ico, docs/features/seo.md; согласован белый круг.
- May change: только app/icon.svg и строка про фон в docs/features/seo.md. Не трогать код, правила, зависимости и другие документы.
- Executor: отдельный агент; лимит 5 минут / 8 вызовов, команды до 30 секунд; прогресс после правки. Missing input / повторный сбой — сообщить, не расширять scope.
- Forbidden: commit, push, deploy, публикации, установка зависимостей, чтение secrets, изменение других файлов.
- Verify: XML parse, белый circle перед графикой, старые paths неизменны; отчитаться о файлах и ограничениях.
- Primary: проверяет diff, запускает проверки и разрешённую публикацию. Не добавлять тесты, зеркалящие единственную строку SVG.

## Lessons (candidates)

- Прозрачные углы ICO не означают отсутствие белого круга: визуальная проверка подтвердила его наличие.
- npm на Node 22.11 пропустил нативные optional bindings; локально добавлены matching versions rolldown/oxc-parser, manifests/lockfile не менялись. Проверки идут на Node 24.8. Ошибок реализации исполнителя при ревью не найдено.

## Not verified

- Обновление значка в Google и уже открытых вкладках зависит от повторного получения иконки; немедленный результат не гарантирован.

## Final status

В работе; исходный checkout и чужие изменения не затронуты.
