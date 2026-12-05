# Ссылка на подготовленный запрос: архитектура пилота

- Created: 2026-12-05
- Repo: uposhuku, отдельный worktree `/private/tmp/uposhuku-request-draft-links`
- Branch / HEAD: `codex/request-draft-links` / `9adc6e7`
- Final status: done для исследования; реализация todo

## Результат и границы

Минимальный срез возможен на существующем RequestComposer: одна D1-таблица подготовленных копий, admin create/revoke, публичное чтение по случайной capability и адаптер формы. Новый редактор, аккаунт автора источника и серверный draft запроса не нужны. Подготовленная копия не является `requests` и не попадает в карту, канал, уведомления или каталог.

Подтверждённые препятствия: `pending=true` активирует публикацию после входа; composer не восстанавливает `pending=false`; useRequestTags не имеет операции атомарного restore; RequestParams хранит внутренние budgetText/dateText только при первом mount. Автоимпорт поверх уже заполненной формы потеряет правки, если не поставить проверку состояния в момент применения.

Root утвердил инженерный transport: fragment capability и read-only POST resolve. UX при занятой форме остаётся предложением для ревью. Миграция/deploy не разрешены этим исследованием.

## Проверенные механизмы

| Что уже есть | Как использовать |
| --- | --- |
| `lib/requests/types.ts`, RequestDraft, предел текста 3–4000 | Единый доменный draft после импорта, files всегда [] для внешней ссылки. Не расширять PublishedRequest. |
| `lib/requests/parse-draft.ts` | Повторная доменная проверка. Нельзя использовать единственным валидатором ссылки: он молча обнуляет некорректный budget, принимает клиентские tag labels, автоматически добавляет теги, по умолчанию включает канал. |
| `lib/requests/edit-draft.ts:initialTagState`, `components/composer/use-request-tags.ts` | Переиспользовать вычисление added/dismissed для точного набора сохранённых тегов. Добавить hook restore(initial), не воспроизводить tag engine в importer. |
| `components/composer/request-params.tsx`, `use-request-params.ts` | Те же budget/deadline/city controls. При применении draft обновить controlled value и безопасно пересоздать только RequestParams по generation key, чтобы старый budgetText/dateText не пережил импорт. |
| `lib/requests/draft.ts` | LocalStorage переживает Google. Импорт сохранять исключительно `saveDraft(draft,false)`. В текущем коде draft хранится только при submit. |
| `components/composer/request-composer.tsx`, `components/auth/use-auth-panel.ts` | Import не вызывает submit/authFlow publish. Текущий submit после явного действия человека сохраняет pending=true; телефон, юридические согласия, fee gate и серверный POST остаются действующими. |
| `lib/auth/client.ts`, `lib/requests/offers.ts:useActiveRequest` | Для принятого импорта composingStore=true, showRequestsListStore=false; это показывает новый composer, сохраняя активный опубликованный запрос. Не обнулять request stores. |
| `components/map/deep-link-sync.tsx` | Есть guest-friendly open=compose. Не смешивать capability с request:<id>, который требует входа и профиля исполнителя. |
| `lib/server/telegram-repo.ts` | Уже есть 24 случайных байта base64url и sha256Hex из kit. Переиспользовать способ генерации/хеширования; не Telegram-таблицу и не consume/binding семантику. `newId` имеет 64 бита и не подходит как bearer capability. |
| `lib/server/route.ts`, `admin.ts` | route auth=admin использует настоящий host/session/invite/TOTP и отвечает 404 постороннему. Схемы Zod уже поддержаны обёрткой. |
| `lib/server/rate-limit.ts`, `attempts.ts` | D1 atomic rate limiter. Использовать adminDecision 30/10min; отдельный resolve rule 60/10min по IP, независимо от значения токена. |
| `app/api/admin/access/route.ts` | Точный Origin и JSON content-type проверяются у admin mutation. Копировать паттерн проверки, не ослаблять getAdmin. |
| `lib/server/db.ts`, `tests/helpers/d1.ts` | Drizzle D1 и тестовая база persist=false с накатыванием SQL миграций. |
| `lib/telemetry/log.ts`, `worker/index.ts`, `kit/telemetry/client/analytics.ts` | Пути пишутся в telemetry; capability в pathname утечёт в журналы/аналитику. Kit не менять здесь. |

Исследованы актуальные AGENTS и профильные architecture/cloudflare/forms/components/react-logic/testing в основном clone, worktree AGENTS/DESIGN и feature docs. В worktree сгенерированный профиль v2, в основном clone v4; файлы правил не переносились. Установки RHF/Yup нет, что прямо оговорено AGENTS: этот срез использует имеющийся composer, миграцию всего form stack не добавляет.

## Capability и HTTP: рекомендуемый контракт

Ссылка: `https://findlyfy.com/draft-request#<token>`. Token — 24 Web Crypto random bytes, base64url без padding, ровно 32 символа `[A-Za-z0-9_-]`. Fragment не содержит текста и не отправляется HTTP-серверу. Не включать в UTM, analytics, source URL или canonical. Не интерпретировать фрагмент как JS/HTML.

Утверждён root публичный **POST resolve с read-only семантикой**, чтобы token не попадал в query/path/access logs. `GET /draft-request` всегда отдаёт только нейтральную оболочку; GET/HEAD crawler не расходует и не назначает ссылку. Повторный resolve допустим любому обладателю до expiry/revoke, не устанавливает автора и не создаёт запрос. Если в будущем нужен именно GET API, нужен отдельный аудит и redaction token в Next/Worker/Cloudflare logs.

1. `POST /api/admin/request-draft-links`, `route({auth:'admin',rate:'adminDecision',body:createSchema})`. Exact same-origin Origin, application/json; тело strict, unknown keys отклонять. Возвращает 201 `{id,url,expiresAt}` с единственным показом исходного token. Нет публичного listing и нет повторного получения токена по id.
2. `DELETE /api/admin/request-draft-links/[id]`, тот же admin/Origin/rate. Идемпотентный revoke существующей записи, 204; неизвестный id 404. Публичный resolve не принимает admin id как capability.
3. `POST /api/request-draft-links/resolve`, `route({auth:'none',rate:'draftLinkResolve',body:resolveSchema})`. Только `{token}`; 200 `{draft,expiresAt}`, без creator/source/admin id. Некорректный формат 400, неизвестный/отозванный/просроченный одинаково 404, limiter 429. No CORS; exact same-origin проверка рекомендована для браузерного fetch. Resolve не читает сессию.

Все ответы API, включая ошибки: `Cache-Control: private, no-store`, `X-Robots-Tag: noindex, nofollow`; не отдавать ETag/304. Общий wrapper в случае throw возвращает failure без этих дополнительных заголовков, поэтому outer response decorator обязан добавить их и к 400/404/429/500. Ожидаемые ошибки не логируют body/token; unexpected ошибки логировать лишь по фиксированному pathname, без сериализации входных payload/SQL bind values.

Страница `app/(map)/draft-request/page.tsx` живёт в существующем map layout и добавляет только DraftLinkEntry, не второй composer. Static metadata: title «Чернетка запиту · Findlyfy», neutral description/OG image, robots index=false/follow=false, canonical без fragment; никаких исходных имён/текста/бюджета в HTML metadata/JSON-LD. Не добавлять в sitemap. Для страницы задать X-Robots-Tag/no-store через scoped headers в next.config; на production Worker должен сохранять page noindex (он уже не ставит глобальное разрешение индексации).

Fragment сначала читается в память и убирается history.replaceState на тот же pathname. Client bootstrap resolve отправляет token в JSON и сразу освобождает его из состояния. Capability не сохраняется в localStorage, не передаётся в auth next. После применения остаётся обычный локальный draft. Browser history, синхронизация браузера и человек, которому передали исходную ссылку, всё равно могут иметь capability; noindex не является контролем доступа.

## Тело create и валидация

```ts
type CreateDraftLink = {
  text: string;                  // trim, 3..4000
  tagIds: string[];               // unique, 0..10, существующие TAGS_BY_ID
  budget: number | null;          // integer 100..10_000_000, UAH, смысл «до»
  deadline: Deadline | null;
  deadlineDate: string | null;    // YYYY-MM-DD, existing resolveDeadlineDate
  cityId: string | null;          // существующий CITIES id
};
type ResolveDraftLink = { token: string };
```

Все ключи обязательны и nullable там, где неизвестно; files/channelOptIn/sourceUrl/pending/userId/authorId запрещены в create. Server строит RequestDraft с каноническими labels из словаря, files=[], channelOptIn=false. В draft нет invented «Віддалено»: cityId=null даёт RequestParams remote=false; не использовать initialRemote(null), который в editor трактует это как «Віддалено».

Внешний агент готовит поля, оператор проверяет происхождение каждого. Для отбора клиента пилота нужна явная информация об Украине из источника; украинский язык этого не доказывает. Это ручное условие discovery, не новый auth/phone gate. Все ответы автору и draft UI на украинском. API не может доказать смысл текста. Budget заполнять только если явно есть гривневая сумма, которую корректно представить как верхнюю границу; exact price, диапазон, другая валюта и неоднозначная цена остаются точно в описании, budget=null. Нельзя округлять внешнюю цену, конвертировать валюту или угадывать срок/город по языку/профилю. deadline/deadlineDate одновременно ненулевые запрещены в create; дата проверяется при create и при открытии. Если дата уже прошла за семь дней жизни ссылки, в форме оставить deadlineDate=null и показать замечание с исходной датой, не подменять срочностью; исходное описание не переписывать.

Публичный payload валидируется на сервере и клиенте по тем же ограничениям. Link text plain text; React рендерит как текст, без innerHTML. Нормализация не запускает AI и не следует внешним ссылкам.

## D1

Новая таблица `request_draft_links`, отдельная от requests:

```text
id TEXT PRIMARY KEY                        // newId('rdl'), admin reference
token_hash TEXT NOT NULL UNIQUE            // sha256Hex(token), never raw token
draft_json TEXT NOT NULL                   // versioned validated envelope {v:1,draft}
created_by_user_id TEXT NULL REFERENCES users(id) ON DELETE SET NULL
created_at INTEGER NOT NULL                // epoch ms
expires_at INTEGER NOT NULL                // created + 7*24*60*60*1000
revoked_at INTEGER NULL
INDEX(expires_at)
```

Capability lookup проверяет hash equality, revoked_at IS NULL и expires_at > now. Истёкшие записи не читаются независимо от cleanup. TTL не выбирается клиентом. В public read нет UPDATE/consume/claimedBy/owner. Revocation не стирает уже полученную человеком копию и не отменяет созданный им запрос; это явно указать оператору.

Prune добавить к существующему `app/api/internal/tick/route.ts`/`lib/server/tick-cleanup.ts`: удалять истёкшие и revoked rows, текст максимум семь дней; не добавлять новый scheduler. Удаление creator может обнулить только audit reference, не создавать владельца внешнего запроса. Для пилота внешние контакты и имена в draft не переносить без необходимости; автоматическое извлечение и хранение полных исходных постов не требуется. D1 не зашифрован: только текст, безопасный для передачи любому обладателю ссылки.

Миграция следующая после фактического последнего номера на момент реализации: сейчас журнал заканчивается 0047_profile_hidden, значит предварительно 0048_request_draft_links. Перед созданием номера перепроверить параллельные изменения. SQL + Drizzle schema/export + journal/snapshot по существующему способу; старые миграции не менять. Накатывание только по отдельному разрешению.

## Импорт в существующую форму

1. DraftLinkEntry передаёт incoming snapshot в маленький createStore; сетевой клиент в lib/requests/draft-links-client.ts, эффекты в use-request-draft-link.ts. Компонент не fetch-ит сам.
2. Composer hook ждёт resolve и актуального состояния формы. Проверка занятости включает text, selected/manual/dismissed tags, **любые** params (включая remote/channel), файлы/upload busy, сохранённый localStorage draft, текущий auth flow. Default params не считаются изменениями. Тест должен включать params-only/file-only форму.
3. При пустой форме атомарно установить text, восстановить tag state через initialTagState, задать params (remote=false при неизвестном city), files оставить пустыми, saveDraft(draft,false), composing=true. Показать заметное «Підготовлена чернетка. Перевірте й опублікуйте від свого імені» и channel=false. Не нажимать submit и не открывать login.
4. При занятой форме **ничего не перезаписывать**. Рекомендация для минимального пилота: inline notice, «Залишити мою чернетку» отменяет incoming, «Застосувати підготовлену» доступна только после самостоятельного завершения/очистки текущей формы. Не добавлять backup/replace диалог и не вызывать files.reset/remove. Возможность заменить с backup потребует отдельного решения; simple confirm недостаточен для файлов и persisted pending.
5. Пользователь успел набрать текст, пока шёл resolve: повторная проверка в apply, epoch/revision guard и AbortController. Поздний результат, второй token и unmount не меняют форму. Повторный effect/StrictMode не сбрасывает правки. Импорт применяется один раз за navigation, не по каждому render.
6. Локальный pending=false draft восстанавливается после Google login без публикации. Добавить безопасное bounded чтение Stored вместо unchecked cast в loadDraft, затем hydration только если текущая форма пустая. Старый pending=true нельзя затирать новым импортом. На draft-link route не исполнять legacy `auth=google` auto-publish effect; сам маршрут импорта никогда не инициирует publish, даже при добавленном query auth=google.
7. Редактирование импортированной формы сохраняет локальную копию pending=false, пока человек не нажал существующий submit. Если storage недоступен, показать до перехода на внешний login, что восстановление не гарантировано, и дать скопировать текст. Не уходить в OAuth молча с потерей правок.
8. Явное «Знайти виконавців» или Enter в обычном composer — существующее действие публикации. Оно запускает прежний publish flow с consent/phone/fee/auth checks; ссылке не даются привилегии. Успешная публикация очищает draft прежним способом. Открытие/resolve/login в режиме login не создаёт request.

## Flow brief: существующий composer

1. Trigger: внешняя ссылка открывает подготовленный draft. Внутренней кнопки-триггера нет; после применения короткая inline метка происхождения, ссылка не выглядит опубликованной задачей.
2. Layer: существующее поле на месте поверх карты на desktop/phone. Новые Screen/Sheet/Dialog не создаются; параметры используют свои имеющиеся popover/sheet.
3. Place: существующий верхний слот composer; карта остаётся доступна, активный опубликованный запрос сохраняется в stores. Импорт переводит composing=true только после безопасного apply.
4. Open: обычное раскрытие существующего поля, без нового morph из внешнего источника. Touch composer привести к motion scale из DESIGN; новых durations не вводить.
5. Close: existing сворачивание пустого поля; заполненное не теряется по тапу вне. Back/route navigation не публикуют. Incoming conflict можно отменить inline; фокус остаётся на текущем поле. Imported текст сохраняется до navigation/login.
6. Inside: один существующий вертикальный textarea scroller, controls/tags в имеющемся tray. Loading/error/expired/conflict — inline статус; retries только явно, не обнуляют текущие поля. Нет «пустого запроса» при API error.
7. Other surfaces: если auth/параметры/редактор уже заняты, отложить apply; не закрывать их и не переключать mode насильно. На холодном переходе обычный composer раскрывается, без открытия feed/inbox/profile editor.
8. Phone/input: проверить 375 px с клавиатурой, перенос chips и существующими parameter sheets; field focus после apply только при отсутствии пользовательского ввода/фокуса в другом control. Tab идёт по существующим controls, focus-visible из kit; hover не нужен. No horizontal scroll.
9. Reduced motion: использовать текущую настройку prefersReducedMotion и шкалу transitions; импортные данные появляются без движения, без новой очереди animation. Если legacy composer при касании меняется, исправление его motion масштабировать вместе с DESIGN current-state записью.

## План файлов и проверки

| Этап | Status | Файлы / проверка / риск |
| --- | --- | --- |
| 1. Ревью контракта | in progress | Root утвердил POST resolve/fragment; ревью отказа от overwrite, budget semantics и channel=false остаётся. |
| 2. Schema/repo/validation | todo | `db/schema-request-draft-links.ts`, export `db/schema.ts`, новая migration, `lib/requests/draft-link.ts`, `lib/server/request-draft-link-repo.ts`. Пределы, hash-only, TTL, revoke, no request side effects. |
| 3. API | todo | Три route-файла выше, rate-limit.ts; заголовки всех веток, Origin, отсутствие public admin fields. Shared route getAdmin, без новой auth логики. |
| 4. Entry и форма | todo | `app/(map)/draft-request/page.tsx`, `components/composer/draft-link-entry.tsx`, `use-request-draft-link.ts`, existing request-composer/use-request-tags/request-params, `lib/requests/draft.ts`, fixed-path client/store. Реальный kit Button/inline status, без local copies. |
| 5. Lifecycle/docs | todo | tick-cleanup + tick route, scoped headers next.config, `docs/features/requests.md`, DESIGN при переводе touched motion; индекс/decision docs основной сессией. |
| 6. Unit/integration | todo | Изолированный Miniflare D1: create/resolve/revoke/expiry boundary, hash-only storage, schema rejects extras, exact label/budget limits, no sessions/requests/channel rows or notifications on lookup; malformed token, 404 equality, repeat resolve stable, cleanup. Route tests: admin guest/TOTP/host, Origin/CORS, rate429, headers на 400..500, no token/body in logs. |
| 7. Hooks | todo | Existing Vitest hooks: empty/dirty/file-only/params-only/old stored pending, delayed resolve after typing, token switch/unmount/StrictMode, exact selected tags включая dismissed, params popup reflects imported budget, unknown city not remote, channel=false. Import never publish nor authFlow publish. Google reload pending=false restores and stays editable, manual submit only publish. |
| 8. Regression proof/checks | todo | Новые regression tests обязаны падать при удалении fix в временной копии. npm run lint/typecheck/test, targeted suites, build/budget; новых dependencies не требуется. |
| 9. UI/runtime приёмка | todo | Root проверяет реальную local page desktop/375, keyboard/focus, guest/user, active request, конфликт, expiry/error, Google test mode и pre-submit network no POST /api/requests. OpenNext preview перед любым production batch; deploy/migrations требуют нового go. |

## Не проверено и риски

Размер реализации ограничить тремя последовательными проверяемыми этапами: (A) таблица/repo/три API с unit checks, (B) existing composer importer и pending/login regression tests, (C) runtime desktop/375 и OpenNext preview. После каждого root ревьювит diff. Admin UI, Studio networking/MCP tool для создания ссылок, source archive, campaign analytics, anti-duplicate и расширение валют не входят в batch. Реальные auth/phone gates и юридические/payment flows не менять; отдельный phone audit ведётся другой сессией.

Код и зависимости не менялись, тесты/браузер не запускались по брифу. Никаких реальных requests, owner data, credentials и outward operations не было.

Link capability не подтверждает личность автора Threads; тот, кому переслали ссылку, может опубликовать свою копию. Нет запрета на повторную публикацию через один token: anti-duplicate/claim не входят в этот пилот. После получения payload expiry/revoke не удаляет локальную копию. Администратор может ошибиться при переносе фактов, и схема этого не обнаружит. Shared device localStorage не является приватным vault.

Форма params показывает budget как «до N ₴», а null city вне формы уже используется как «Віддалено» в опубликованном домене. Import UI не должен скрывать эту разницу и заполнять неизвестное. Если требуются отдельные валюты/диапазоны/unknown vs remote после публикации, нужен отдельный доменный срез.

Существующий `route` читает request.json без собственного byte cap. Для новых публичных resolve route нужен небольшой bounded JSON reader (fixed token body <=1KiB) на границе; для admin create <=32KiB. Не менять глобальную wrapper семантику без ревью. Злоупотребления ограничиваются IP rate и random capability, без добавления captcha/ослабления иных checks.

## Lessons (candidates)

- Нейтральный noindex не защищает capability в pathname от собственной аналитики.
- pending=false само по себе не заполняет существующую форму: нужны hydration, conflict guard и проверка позднего ответа.
- Simple confirm replace не сохраняет локальные файлы и несохранённые условия; минимальный безопасный вариант не перезаписывает занятую форму.
