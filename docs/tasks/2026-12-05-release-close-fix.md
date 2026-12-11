# Findlyfy: выпуск исправлений закрытия и очистки

- Created: 2026-12-05
- Project / repo: uposhuku
- Final status: done

## Goal

По сообщению Макса проверить, почему исправления закрытия/очистки Findlyfy не видны на production, и выпустить проверенный PR6 с живой приёмкой. Не путать с отдельным UI Marketing Studio и не менять семантику очистки всех условий без отдельного требования.

## Done criteria

- [x] Установлены точные PR/merge SHA/CI/deploy status по актуальному GitHub, не по памяти.
- [x] Подготовлен конкретный проверенный batch для отдельного разрешения владельца; source не меняется без доказанного нового дефекта.
- [x] Макс явно разрешил выпуск PR6 и поручил далее самостоятельно выкладывать необходимые исправления без повторного approve в чате. Новая семантика полной очистки всех условий не добавляется без доказанного требования.
- [x] Разрешённый deployment завершился успешно; проверены точная версия и гостевые закрытие/очистка/повторное открытие desktop/375 без реальных публикаций.
- [x] Документированы исход, актуальное поведение и непроверенное.

## Items

| # | Item / check / risk | Status | Evidence |
|---|---|---|---|
|1|Различить Studio/Findlyfy и проверить release. Риск ответить про другой продукт.|done|Production issue отделён от Studio: PR6 merge6686b71 и ожидающийdeploy; Studio interaction передан владельцу отдельного чата. Выпущен существующий проверенный fix закрытия, новую семантику полного reset не добавляли.|
|2|Проверить batch и зависимость approval. Риск выкатить посторонние изменения.|done|PR6 head784d9cc, merge6686b71b15c65040e726088b2bbda792e0ee50df;10files,472+/18-. Изменены composer lifecycle, import notice callback, mobile card geometry, tests/docs. Нет migrations/auth/payments. Check job145783294318 success, включая deadcode/tests/build/budget. Deploy145785834394 waiting; production environment29607800038 требует approval, текущий клиент может approve.|
|3|Отдельное разрешение и штатный deployment exactbatch. Риск принять старое goPR4/merge за releasego.|done|Авторизация Макса записана ниже и в AGENTS.md. cf:build PASS; OpenNext local workerd3039 GET/ и/draft-request200. Штатный approval productionenvironment29607800038, deployment8314062193; workflow47555061271/deploy145785834394 success.|
|4|Гостевая приёмка deployed версии и итог.|done|Свежая изолированная IAB-вкладка production /draft-request: desktop1440×900 и375×812 — ввод синтетического текста/очистка/outsideclick/phaseclosed/reopenopen PASS.375px scrollWidth375, textLength0, keyboardfocus-visible Budget outlineauto1px. Тестовая вкладка закрыта,viewportreset; публикаций/аккаунтов нет.|

## Decisions

- Доказанная причина отсутствия этого fix в ожидающем pipeline: manual production environment approval. Это не ошибка CI; check зелёный, deploy не стартовал.
- Подготовленный PR6 устраняет повторное раскрытие очищенного поля/потерю click и перекрытый мобильный крестик; сохраняет условия. Полная очистка всех тегов/условий может быть другой просьбой, её нельзя выдать за уже выполненную.
- Использовать существующий GitHub workflow, не менять защиту environment. Перед approval заново проверить production SHA и pending batch.

## Lessons (candidates)

- Merge и успешный CI не доказывают deployment: проверять отдельно status deploy и protection approval.

## Not verified

- Реальный импорт по пользовательской capability-ссылке и крестик реальной карточки после deployment не повторялись. Полная предварительная приёмка исходного PR6 (2101 tests,desktop/375/touch,X/notice,regression red/green) — в 2026-12-05-draft-close-fix.md; актуальный GitHub check подтвердил зелёный полный pipeline, включая deadcode.
- Новая семантика «стереть все теги/условия» не реализовывалась. PR6 сохраняет условия при сворачивании; это не подтверждение нового полного reset.
- OAuth/аккаунты/реальные публикации/отправки не проверялись. Owner tabs/data не открывались. Выполнена гостевая production-проверка пустой формы после очистки синтетического текста.
- Во встроенном браузере первая навигация задержалась; последующие DOM-проверки прошли быстро. Попытка mock interception не использовалась для результата: синтетический resolve не отправлен/не подменён, patterns очищены, temporary tab закрыта. Python HTTPS probe не прошёл из-за локального CA; system curl с обычной TLS-проверкой подтвердил HTTP200/no-store/noindex/X-OpenNext.


## Final status

05.12.2026, 21:14 CET: production выпуск PR6 успешно завершён. Merge/release6686b71b15c65040e726088b2bbda792e0ee50df, Worker version d15f63e3-fd6c-48de-989f-aad6ef5218ad. Обе D1 migration-команды сообщили No migrations to apply. [Workflow](https://github.com/todorowMax/uposhuku/actions/runs/47555061271) и deployment8314062193 имеют state success.

После выпуска гостевая форма production проверена desktop/375: очищается, остаётся закрытой после outsideclick, открывается снова; мобильный keyboard focus виден, ширина не переполнена. Исходники runtime не менялись этим выпуском. Перед публикацией результатов тестовая вкладка закрыта, viewport восстановлен; новых запросов/аккаунтов/комментариев не создавалось. Локальный preview завершён по hard timeout после успешных GET200.

Постоянное разрешение владельца на самостоятельный выпуск порученных исправлений записано в AGENTS.md, раздел Environments and deploy. Защита GitHub environment не менялась; агент исполнил штатное review для этого batch.


## Авторизация владельца

05.12.2026 Макс: «Deployть можешь без подтверждения, я тебе разрешаю… если ты сказал, что надо пофиксить, выложить, то фикси и выкладывай, не надо ждать моего там approveа».

Применяем к выпуску этого PR6 и необходимым выпускам порученных исправлений. Не просим повторное разрешение в чате; агент выполняет штатный GitHub approval после проверки конкретного batch. Не отключаем environment protection и не переносим разрешение на незаказанные публикации/рассылки/новые внешние действия. Это последнее указание владельца имеет приоритет над прежним GIT-4 в этой работе.

Перед build: свежий production ref6686b71, pending environment29607800038/current_user_can_approve=true. Деревья worktreeHEAD784d9cc и merge6686b71 идентичны:6bfaad6c178f19ff425a30c63d09dd9f63f5552b. CI проверяет именно этот batch; runtime код не меняется.
