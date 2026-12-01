# Сборка трёх веток и выкладка на dev

- Created: 2026-12-01
- Project / repo: Findlyfy
- Final status: in progress
- Next step / owner: сессия сборки: пуш, CI, выкладка на dev.

## Цель и критерии

Всё готовое из параллельных сессий лежит в одной ветке `development`, запушено и выложено на `dev.findlyfy.com`. Макс разрешил 01.12: «Да, собрать на dev». Прод этим не разрешён.

Состояние на 01.12 10:56: `development` на `dbefa40`, дерево чистое, на 4 коммита впереди GitHub (`ae4d492`, `dc07073`, `8816d4e`, `dbefa40` из сессий про ключи банка и карту). Сжатие фото в WebP, комиссия, свой профиль и чат с картой уже в `development`. Новых миграций в трёх ветках нет.

| # | Шаг | Статус | Файлы, проверка и риск |
| --- | --- | --- | --- |
| 1 | Проверить, что в папке никто не работает | done | `git status`, ветка, HEAD, новые коммиты после `dbefa40`, запущенные сессии в этой папке (`list_sessions`). Риск: сессии «Профиль: высота карточки и отступы» и «Комиссия: слить ветку и запустить на dev» коммитили сюда утром 01.12. Чужие незакоммиченные правки не трогать. **Доказательство:** 01.12 10:57: у всех сессий `list_sessions` показал `isRunning: false`, процессов `next dev`, `vitest`, `wrangler` нет, дерево чистое (кроме этого документа), HEAD `dbefa40`, новых коммитов нет. |
| 2 | Слить `refs/heads/claude/infallible-mcnulty-4aacb9` | done | Очистка метаданных фото в файлах запроса. Конфликт: `docs/tasks/README.md`. **Доказательство:** `c4b95d4`; конфликт только в `docs/tasks/README.md`, оставлены обе стороны. |
| 3 | Слить `refs/heads/claude/dazzling-mendel-407faa` | done | Sandbox-CSP для файлов запроса: `lib/security-headers.ts`, `worker/index.ts`, `next.config.ts`. Конфликт: `docs/tasks/README.md`. Проверить, что правки CSP из WebP (`1888ce9`) сохранились. **Доказательство:** `9bca664`; кроме README конфликты в `app/api/request-files/[id]/route.ts` (оставлены `requestFileBody` и `requestFilePolicy`) и `docs/features/requests.md` (новая фраза про CSP плюс абзац про метаданные). `lib/security-headers.ts` слился сам, комментарий WebP на месте. До коммита: typecheck и 45 тестов файлов запроса. |
| 4 | Слить `refs/heads/claude/elated-goldwasser-3ba193` | done | Переписки по ролям, новая редакция политики 2026-12-01. Конфликты: `components/chat/inbox/use-inbox.ts`, `docs/features/chat.md`, `docs/features/legal-consents.md`, `docs/tasks/2026-11-30-chat-role-filter.md` (взять версию ветки, она новее), `docs/tasks/README.md`. `lib/legal/config.ts` и `privacy.ts` сливаются сами: проверить, что тексты комиссии на месте. **Доказательство:** `b63fa5a`; в `use-inbox.ts` оставлены оба импорта, в `chat.md` объединён список тестов и строка про фото, документ задачи про роли взят из ветки, в README убран дубль строки. `privacy.ts` и `config.ts` слились сами: тексты комиссии на месте, к ним добавились только абзац о профиле и дата политики 2026-12-01. |
| 5 | Проверки на собранном коде | done | `npm run lint:ci`, `npm run deadcode`, `npm run typecheck`, `npm test`, `npm run cf:build`, `npm run budget` (`/` не больше 1 650 000, запас мал). **Доказательство:** на `b63fa5a`, все с кодом 0: `lint:ci` (eslint 400 из 400, stylelint 4 из 4), `deadcode`, `typecheck`, `npm test` 1756/1756 (188 файлов), `cf:build`, `budget`: `/` 1 646 944 из 1 650 000 (запас 3 056 байт). |
| 6 | Пуш | todo | `git push git@github.com:todorowMax/uposhuku.git development`, затем результат CI на этом SHA. |
| 7 | Выкладка на dev | todo | Из основной папки (там привязан профиль wrangler `findlyfy`). Сначала список неприменённых миграций dev, применять только к dev. `npm run cf:build`, `npm run cf:deploy:development -- --message <sha>`. После: `/` и `/pro-servis` отвечают 200, ошибок в консоли нет. |

## Решения

- Только dev. Прод требует отдельного «да».
- Ветки сессий не пушить и не удалять, их worktree не убирать.
- Скриншоты не делать (решение Макса): проверки тестами и текстом, непросмотренный интерфейс назвать.
- Фразу об обязательстве платить 5% в `lib/legal/terms.ts` эта задача не добавляет: по ней Макс ничего не решил.

## Not verified

Заполняется после проверки.

## Final status

Не начато.
