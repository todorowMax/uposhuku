# Выпуск понятного открытия заявки

- Created: 2026-12-05
- Project / repo: uposhuku
- Final status: done

## Goal

Выпустить согласованное исправление PR7 на production и проверить настоящую ссылку в браузере.

## Done criteria

- [x] PR7, финальный head30099e6 и состав партии проверены; нет посторонних runtime/migration изменений.
- [x] Зависимости установлены в checkout; cf:build, budget и OpenNext/workerd preview проверены до release.
- [x] PR слит через GitHub UI с проверкой head; production CI/check/deploy успешно завершены.
- [x] На production повторная та же ссылка не показывает ложного конфликта, другая переключается с сохранением прежней; 375px/desktop.
- [x] Реальные заявки не публиковались; ограничения проверок перечислены.

## Items

| # | Item / files / check / risk | Status | Evidence |
| --- | --- | --- | --- |
| 1 | PR7, upstream, diff, auto-deploy и миграции; риск чужого batch | done | Baseproduction6686b71, ready/clean, AUTO_DEPLOY_PRODUCTION=true. Миграций/config/payment/auth diff нет. Дополнительно необходима оптимизация того же draft-link пути для budget. |
| 2 | npm install в checkout, cf:build/budget, OpenNext preview; риск проверить лишь next dev | done | npm install/cf:build/lint:ci/typecheck exit0. Все8budgets pass: /1669557, /draft-request1669921 из1670000. Notice4601Б и resolve686Б вне first-load графа; comparator parity3249пар;46hooks+33unit passed. Main проверил workerd: A→A без конфликта, B явная замена, reload→возврат A;1440/375px без overflow, CTA внутри формы. |
| 3 | Ready, merge, CI и production deploy; риск неуспешной сборки | done | PR7 merged через GitHub UI; head30099e6, merge91dc238, trees совпадают. [Workflow47570421162](https://github.com/todorowMax/uposhuku/actions/runs/47570421162) SUCCESS:237files/2123tests, lint/deadcode/types/build/budget. Production environment approval выполнен по go владельца. D1+telemetry:No migrations. Worker8d0ca71e-9192-4d74-b120-635992450655 опубликован21:29UTC. |
| 4 | Production browser, exact payload/повтор/разные ссылки, desktop375 | done | marketing_v2→повтор без конфликта→analytics_v1 явное открытие→reload→вернутьmarketing_v2→повтор. Полный текст совпадает, SMM/Веб-аналітика сохранены, неизвестные поля пусты, кнопок «застосувати» нет.1440px no overflow;375px scrollWidth375, form343px top24/bottom354, CTA bottom345 внутри. Tab:restore focus-visible, outline1px; Enter вернул маркетинговую копию. Самопроверки internal=1. Ничего не публиковали. |
| 5 | Документы, итог и Not verified | done | Этот документ и исходная задача обновлены; общие правила/feature behaviour не изменились после ревью. |

## Decisions

- Макс явно разрешил выпуск именно PR7 в сообщении «давай тогда выкатывать… всё, нравится» 05.12.2026. Повторное разрешение не требуется. Никаких новых runtime изменений под это разрешение.
- Production получает только merge. Использовать текущий CI deploy с check-зависимостью; не выполнять git merge/CLI merge и не обходить проверку тестов.
- До merge выполнить настоящий OpenNext preview (CF-4) и локальную установку зависимостей без shared symlink (CF-5).
- Выявленное превышение JS исправляется внутри той же функции до merge: разрешены только её разделение загрузки/сокращение лишних зависимостей, без изменения UX и guard. Это необходимая часть разрешённого batch; лимиты не поднимать.

## Lessons (candidates)

- В исходном расследовании полный npm test упирался в лимит; production pipeline не должен выпускать worker до зелёного check.
- Перед выбором лимита полного suite проверить предыдущий зелёный CI: базовый прогон уже занимал5мин41с, что больше прежнего локального лимита300с. Локальные таймауты не устанавливают причину ошибки, финальный LinuxCI всё же прошёл.

## Not verified

- Полный локальный suite ранее дважды не завершился за300s; финальный полный LinuxCI прошёл2123теста. Причина локальных сбоев в feed-city-paging не установлена.
- Реальная публикация/вход/телефон не входят в smoke и не будут автоматически выполняться.
- Не проверялось одновременное редактирование в нескольких вкладках.

## Final status

05.12.2026: [PR7](https://github.com/todorowMax/uposhuku/pull/7) выпущен на production merge91dc238. Полный CI и deploy успешны, реальная ссылка проверена в браузере на1440/375px, повторного ложного конфликта нет. Отправки в Threads и публикации заявок не выполнялись.
