# Выпуск понятного открытия заявки

- Created: 2026-12-05
- Project / repo: uposhuku
- Final status: in progress
- Next step / owner: основная сессия проверяет PR7; исполнитель готовит build/preview, после этого основной выполняет merge и проверку production.

## Goal

Выпустить согласованное исправление PR7 на production и проверить настоящую ссылку в браузере.

## Done criteria

- [ ] Точный PR7/head007781e и состав партии проверены; нет посторонних runtime/migration изменений.
- [ ] Зависимости установлены в checkout; cf:build, budget и OpenNext/workerd preview проверены до release.
- [ ] PR слит через GitHub UI/API с проверкой head; production CI/check/deploy успешно завершены.
- [ ] На production повторная та же ссылка не показывает ложного конфликта, другая переключается с сохранением прежней; 375px/desktop.
- [ ] Реальные заявки не публиковались; ограничения проверок перечислены.

## Items

| # | Item / files / check / risk | Status | Evidence |
| --- | --- | --- | --- |
| 1 | PR7, upstream, diff, auto-deploy и миграции; риск чужого batch | done | Baseproduction6686b71, ready/clean, AUTO_DEPLOY_PRODUCTION=true. Миграций/config/payment/auth diff нет. Дополнительно необходима оптимизация того же draft-link пути для budget. |
| 2 | npm install в checkout, cf:build/budget, OpenNext preview; риск проверить лишь next dev | done | npm install/cf:build/lint:ci/typecheck exit0. Все8budgets pass: /1669557, /draft-request1669921 из1670000. Notice4601Б и resolve686Б вне first-load графа; comparator parity3249пар;46hooks+33unit passed. Main проверил workerd: A→A без конфликта, B явная замена, reload→возврат A;1440/375px без overflow, CTA внутри формы. |
| 3 | Ready, merge, CI и production deploy; риск неуспешной сборки | todo | Production pipeline сначала check, затем deploy; CI до merge для baseproduction не запускается. Не обходить pipeline. |
| 4 | Production browser, exact payload/повтор/разные ссылки, desktop375 | todo | Без реальной публикации, входа/телефона/платежей и изменений чужих данных. |
| 5 | Документы, итог и Not verified | todo | |

## Decisions

- Макс явно разрешил выпуск именно PR7 в сообщении «давай тогда выкатывать… всё, нравится» 05.12.2026. Повторное разрешение не требуется. Никаких новых runtime изменений под это разрешение.
- Production получает только merge. Использовать текущий CI deploy с check-зависимостью; не выполнять git merge/CLI merge и не обходить проверку тестов.
- До merge выполнить настоящий OpenNext preview (CF-4) и локальную установку зависимостей без shared symlink (CF-5).
- Выявленное превышение JS исправляется внутри той же функции до merge: разрешены только её разделение загрузки/сокращение лишних зависимостей, без изменения UX и guard. Это необходимая часть разрешённого batch; лимиты не поднимать.

## Lessons (candidates)

- В исходном расследовании полный npm test упирался в лимит; production pipeline не должен выпускать worker до зелёного check.

## Not verified

- Production CI и production browser пока не проверены. Локальный полный suite ранее дважды не завершился за300s; новые79профильных тестов и production build/preview прошли.
- Реальная публикация/вход/телефон не входят в smoke и не будут автоматически выполняться.

## Final status

В работе: release batch разрешён владельцем, подготовка начата.
