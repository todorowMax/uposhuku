# CSP файлов запроса доходит до клиента

- Created: 2026-12-01
- Project / repo: uposhuku (Findlyfy)
- Final status: done в коде и проверках, на dev с 01.12 (версия `f8b021d4`), на проде нет

## Goal

`docs/features/requests.md` обещает, что `GET /api/request-files/:id` отдаёт файл с `sandbox`-CSP. Маршрут ставит `default-src 'none'; sandbox`, но клиент получает общую политику сайта. Нужно, чтобы политика файла доходила до клиента на `next dev` и на воркере.

## Причина (проверено до правки)

Заголовок маршрута перезаписывают два слоя, каждый по отдельности:

1. `next.config.ts` вешает `securityHeaders()` на `/:path*`. И Next, и OpenNext отдают приоритет заголовкам из конфига перед заголовками ответа маршрута.
2. `worker/index.ts` делает `headers.set` всеми `securityHeaders()` на каждый ответ OpenNext.

Запрос своего тестового файла на `next dev` (порт 3032) и на локальном воркере (`cf:preview`, порт 8788): `content-security-policy: object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; report-uri /api/csp-report`, без `sandbox`.

Другие маршруты с собственной CSP: поиском по `app`, `lib`, `worker`, `kit`, `public/_headers` не найдено. Фото чата, фото спора и `/api/uploads` ставят только `content-type`, `cache-control` и `nosniff`.

## Done criteria

- [x] Ответ `GET /api/request-files/:id` несёт CSP с `default-src 'none'` и `sandbox` на `next dev` и на локальном воркере.
- [x] Заголовки остальных ответов не изменились (сравнение до и после).
- [x] Тест падает без правки и проходит с ней.
- [x] `npm run lint:ci`, `npm run typecheck`, `npm test` проходят.
- [x] `docs/features/security.md` и `requests.md` соответствуют коду.

## Items

| # | Item | Status | Evidence |
| --- | --- | --- | --- |
| 1 | Воспроизвести на `next dev` и воркере, найти другие свои CSP | done | см. «Причина» |
| 2 | Тест на заголовки трёх слоёв (маршрут, `next.config.ts`, воркер) | done | `tests/unit/request-file-csp.test.ts` и строка в `request-files.test.ts`; до правки 6 из 18 падали (пути файлов в обоих слоях) |
| 3 | Политика файла в `lib/security-headers.ts`, выбор по пути в обоих слоях | done | `requestFilePolicy`, `REQUEST_FILE_SOURCE`, `securityHeaders({ pathname })` |
| 4 | Проверить заголовки после правки на `next dev` и воркере, картинку в браузере | done | см. «Проверка» |
| 5 | Документы фич и правило `security.md` | done | `docs/features/security.md`, `requests.md`, `.claude/rules/features/security.md` |
| 6 | `lint:ci`, `typecheck`, `test`, коммит в своей ветке | done | `lint:ci` exit 0, `typecheck` exit 0, `npm test` 156 файлов и 1513 тестов; ветка `claude/dazzling-mendel-407faa` |

## Проверка

Локально, свои тестовые файлы и тестовый вход.

- `next dev` (порт 3032) и `cf:build` + `cf:preview` (порт 8788): ответ 200 с файлом (txt, png), 401 гостю, путь с закодированным id (`%38`) и с `?x=1` идут с `default-src 'none'; sandbox; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'`. Заголовок CSP один.
- Воркер, сравнение до и после: изменилась только CSP на путях файла. `/`, `/api/auth/me`, `/api/request-files`, 404-страницы и остальные заголовки те же.
- `/api/%72equest-files/<id>` и `/api/request-files%2F<id>` до маршрута не доходят (404), то есть обойти политику кодированием пути не получилось.
- Chrome (панель приложения), воркер: PNG 1600×1200 вписывается в окно, клик увеличивает до натурального размера. Маленькая картинка стоит в левом верхнем углу: inline-стили просмотрщика запрещены политикой, в консоли об этом три ошибки.
- Headless Chrome с отдельным профилем, воркер: клик по ссылке `target="_blank"` на txt скачал файл.

## Decisions

- Политика выбирается по пути запроса в `lib/security-headers.ts`, а не «воркер сохраняет CSP, если маршрут её поставил» (why: внутри Next конфиг всё равно перекрывает маршрут, воркер уже не видит его заголовок; к тому же любой ответ смог бы ослабить общую политику) -> stays here
- Политика файла это `default-src 'none'; sandbox` плюс те же `object-src`, `base-uri`, `form-action`, `frame-ancestors`, что действуют на всём сайте (why: `default-src` не покрывает `base-uri`, `form-action` и `frame-ancestors`; без них ответ с файлом стал бы слабее прежнего) -> `docs/features/security.md`
- `report-uri` в политике файла не ставим (why: у такого документа всё запрещено по замыслу, и браузер слал бы отчёты, например, о своей же иконке вкладки) -> stays here

## Lessons (candidates)

- Заголовок, поставленный route handler'ом, на этом стеке проигрывает `headers()` из `next.config.ts`; тест, который вызывает только функцию маршрута, этого не видит.

## Not verified

- Развёрнутый воркер (`dev.findlyfy.com`, прод): ничего не выкладывалось.
- Safari, Firefox и телефон: открытие картинки и скачивание файла с `sandbox`-CSP там не проверялись.
- Клик по ссылке из самой ленты или карточки запроса: проверена такая же ссылка, созданная на странице того же сайта.
- jpg, webp, gif, pdf и офисные файлы в браузере не открывались; политика для них та же.

## Final status

2026-12-01: `sandbox`-CSP доходит до клиента на локальном `next dev` и локальном воркере, проверки зелёные. Коммит в ветке `claude/dazzling-mendel-407faa`, не запушен, в `development` не влит.

2026-12-01, решение владельца: политика остаётся строгой, `style-src 'unsafe-inline'` не добавляется; то, что маленькая картинка открывается не по центру, принято.

2026-12-01: влито в `development` (`9bca664`) и выложено на dev (`f8b021d4`). На dev ответ гостю (401) на `/api/request-files/1` несёт `default-src 'none'; sandbox`; ответ 200 с самим файлом не проверялся.
