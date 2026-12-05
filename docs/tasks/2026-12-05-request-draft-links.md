# Ссылки на подготовленные запросы

- Created: 2026-12-05
- Project / repo: uposhuku
- Final status: partly done
- Next step / owner: владелец рассматривает PR и отдельно разрешает выпуск; рабочая публичная ссылка ещё не создана.

## Goal

Подготовленная копия задачи открывается по непрозрачной ссылке и редактируется в существующем composer. Открытие не публикует запрос и не назначает автора.

## Done criteria

- [x] A: строгая схема, D1 hash-only, TTL 7 дней, admin create/revoke, публичный read-only POST resolve.
- [x] Все ответы API no-store/noindex; body capped, Origin/admin/rate проверки сохранены.
- [x] Изолированные lifecycle/HTTP/privacy тесты, regression proof; typecheck и lint.
- [x] B: existing composer, pending=false, защита dirty формы и login; root review и независимое ревью Terra.
- [x] C: runtime desktop/375, keyboard/focus и OpenNext preview.

## Items

| # | Item / files / check / risk | Status | Evidence |
| --- | --- | --- | --- |
| 1 | Schema/validation/repo; db, lib/requests/draft-link.ts; риск утечки токена/придуманных фактов | done | schema/repo + migration0048, D1 lifecycle tests |
| 2 | admin create/revoke, resolve; headers/body/Origin/rate; риск публичной записи | done | HTTP tests: no session resolve, Origin/admin, capped streams, 400/403/404/405/429/500 headers |
| 3 | TTL prune через existing tick, D1/HTTP tests и mutation proof; риск затронуть чужие данные | done | 28 targeted pass; expiry mutation и отсутствие sanitizer дают ожидаемый fail, own file восстановлен в finally |
| 4 | Root review A; composer B с dirty/pending/login tests | done | Общий прогон235 файлов/2084 теста; последние16 hooks отдельно. Mutation proof: TTL, sanitizer, storage validation, stale attempt и окно POST. Typecheck и lint:ci проходят. |
| 5 | Runtime C | done | Root: desktop/375, keyboard focus, поля/сумма/город, conflict/clear/apply, reload, ordinarylogin cancel и simulated callback. cf:build и локальный Workerd preview проходят; noindex/no-store, нейтральный HTML, resolve200/404/405. |
| 6 | Отдельное решение о deploy/migrations и публичной ссылке | todo | Требуется go владельца на конкретный batch; production не изменён. |

## Decisions

- Root утвердил fragment capability + read-only POST resolve, channel=false, UAH только как явный cap.
- При занятой форме импорт не перезаписывает её. Auth/phone/payment/consent gates не меняем.
- Unit D1 persist=false и отдельная локальная worktree D1 для browser fixtures; нет реальных requests, отправок, credentials и production deploy. После UI: users0 requests0 links2.
- Первый кандидат из Киева исключён: маникюр не относится к цифровым услугам Findlyfy. UIUX-кандидат используется только локально: связь автора с Украиной неизвестна, бюджет отсутствует. Синтетическая сумма25000/Киев проверяет перенос полей, не является бюджетом реального автора.
- Владелец одобрил компактное уведомление внутри поверхности composer на375px. Humanizer применяется к первому украинскому комментарию; основной CTA ведёт к подготовленному запросу, без длинного тире и обещаний гарантированных откликов.
- Текущий workflow умеет условный auto-deploy после push в development/production; ветка codex/request-draft-links не запускает deployment. Не merge/push в общие ветки без отдельного решения. Запись старого AGENTS о CI только для проверок устарела; workflow не менялся этой задачей.
- Архитектурный контракт: request-draft-link-design.md; feature docs обновлены при итоговой приёмке.

## Flow brief


1. Trigger: внешняя ссылка открывает подготовленный draft. Внутренней кнопки-триггера нет; после применения короткая inline метка происхождения, ссылка не выглядит опубликованной задачей.
2. Layer: существующее поле на месте поверх карты на desktop/phone. Новые Screen/Sheet/Dialog не создаются; параметры используют свои имеющиеся popover/sheet.
3. Place: существующий верхний слот composer; карта остаётся доступна, активный опубликованный запрос сохраняется в stores. Импорт переводит composing=true только после безопасного apply.
4. Open: обычное раскрытие существующего поля, без нового morph из внешнего источника. Touch composer привести к motion scale из DESIGN; новых durations не вводить.
5. Close: existing сворачивание пустого поля; заполненное не теряется по тапу вне. Back/route navigation не публикуют. Incoming conflict можно отменить inline; фокус остаётся на текущем поле. Imported текст сохраняется до navigation/login.
6. Inside: один существующий вертикальный textarea scroller, controls/tags в имеющемся tray. Loading/error/expired/conflict — inline статус; retries только явно, не обнуляют текущие поля. Нет «пустого запроса» при API error.
7. Other surfaces: если auth/параметры/редактор уже заняты, отложить apply; не закрывать их и не переключать mode насильно. На холодном переходе обычный composer раскрывается, без открытия feed/inbox/profile editor.
8. Phone/input: проверить 375 px с клавиатурой, перенос chips и существующими parameter sheets; field focus после apply только при отсутствии пользовательского ввода/фокуса в другом control. Tab идёт по существующим controls, focus-visible из kit; hover не нужен. No horizontal scroll.
9. Reduced motion: использовать текущую настройку prefersReducedMotion и шкалу transitions; импортные данные появляются без движения, без новой очереди animation. Если legacy composer при касании меняется, исправление его motion масштабировать вместе с DESIGN current-state записью.


## Lessons (candidates)

- Токен в pathname утекает в собственные журналы; fragment + POST body исключает этот путь.
- Drizzle exception может включать bound draft text: новые repo операции и HTTP boundary заменяют исключение фиксированной ошибкой без cause до shared failure().

## Not verified

- Production/remote migrations, настоящий Google-вход и Telegram-подтверждение, реальная публикация/отправка, конверсия и полный signed-in путь с файлами не проверялись. Серверные phone gates не менялись.
- Admin API проверен изолированными HTTP tests, локальный browser payload внесён fixture script напрямую. Workerd realtime WebSocket не проверялся.
- Итоговые lint:ci/typecheck прошли; полный npm test -- --maxWorkers=2:235 файлов/2084 теста,365.77s. Последние16 hooks после блокировки окна POST и unit storage отдельно проходят. Первый unconstrained прогон остановился по180s, без результатов; rerun с2 workers завершён.
- cf:build и budget проходят. Новый /draft-request включён в budget1670000, измерение1668856 (запас1144); /1668373. Framework усиливает cache-control404 дополнительными no-cache/max-age0/must-revalidate, private/no-store и noindex сохранены.
- Node 22 npm ci --ignore-scripts исходно упал из-за несогласованных peer entries в lock. Установлено в worktree через существующий Node 24.8 и npm ci --legacy-peer-deps --ignore-scripts; package.json/lock не изменены, symlink не применялся.
- Prune выполняется существующим tick: после 7 дней чтение запрещено немедленно, физическая очистка зависит от следующего успешного tick. Истёкшая исходная дата возвращается без молчаливой замены, B показывает её для исправления.

## Final status

05.12.2026. Локальная реализация и ревью завершены. Sol реализовал backend и общий прогон, Terra реализовали форму/уведомление и независимое ревью; root проверил diff, страницу и собранный Worker. Блокирующие находки исправлены с регрессиями, визуальный вариант одобрен владельцем. Публичный выпуск и отправка не разрешены.

## Локальные runtime fixtures

`tools/local-draft-link-fixtures.ts` запускается из worktree существующим Node 24: `node --import tsx tools/local-draft-link-fixtures.ts --local`. Проверены официальные [D1 CLI flags](https://developers.cloudflare.com/d1/wrangler-commands/) и help установленного Wrangler. Скрипт принимает только --local, требует isolated worktree без env/credential файлов, задаёт local D1 для каждой операции и не запускает dev server.

Локальные миграции применены в `.wrangler/`. Подготовлены две ссылки в ignored `.cache/local-draft-link-fixtures.json`: UI/UX mobile с предоставленным текстом и неизвестными бюджетом/географией; отдельный явно синтетический пример с cap 25000 UAH и cityId=kyiv. По обе стороны seed users=0, requests=0. Созданы только capability rows с creator=null; настоящий admin endpoint этим seed не проверен.

Первый запуск остановился до побочных действий: top-level await несовместим с CJS tsx в этом package. Исправлен async main, повтор прошёл. URL содержит только случайную capability, исходный текст хранится в локальном payload. Никаких remote операций и публикаций.

## PR и финальная проверка deadcode

[Draft PR 4](https://github.com/todorowMax/uposhuku/pull/4), реализация commit `80dc3ec`. Merge/deploy не выполнялись. Pre-commit strict и pre-push typecheck/ratchet прошли (385 ESLint / 4 Stylelint baseline warnings).

Повторный deadcode завершился с exit1: единственная находка `tools/local-draft-link-fixtures.ts`. Процесс стартовал до добавления точного entry в knip.json; исправление уже включено в80dc3ec. Других findings нет. Зелёный прогон с актуальным config ещё не подтверждён: PR CI pending. Первый запуск был остановлен по120s. Локальный preview3037 отвечает200.
