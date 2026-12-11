# quinnjr/threads-mcp

Проверен локальный commit `d72ef08bf8a64ff20cc293a9e68c509c6af0186b`. Лицензия: MIT ([текст](https://github.com/quinnjr/threads-mcp/blob/d72ef08bf8a64ff20cc293a9e68c509c6af0186b/LICENSE)).

**Канал и доступ.** Threads Graph API и MCP stdio; статический токен либо TokenManager в клиенте; OAuth-код отдельно.

| Заявление | Факт в исходниках / граница проверки |
| --- | --- |
| README описывает расширенный клиент | MCP server объявляет восемь tools; наличие EnhancedThreadsClient само по себе не доказывает его использование во всех MCP вызовах. |

**Надёжность.** Поддерживаются параметры курсора; OAuth TokenManager умеет обновлять токен заранее, в OAuth-ветке `src/index.ts` он подключается к основному клиенту, при статическом токене — нет. Enhanced client содержит cache/rate limiter и webhook; entrypoint создаёт обычный ThreadsClient, не EnhancedThreadsClient. Сетевой retry для основного клиента не подтверждён.

**Для Studio.** Рассмотреть паттерны token manager и тестов, отдельно проверить связность расширенного клиента, срок хранения и запись токенов.

## Операции

- [src/server.ts](https://github.com/quinnjr/threads-mcp/blob/d72ef08bf8a64ff20cc293a9e68c509c6af0186b/src/server.ts): `threads_get_profile`, `threads_get_threads`, `threads_get_thread`, `threads_create_thread`, `threads_get_insights`, `threads_get_replies`, `threads_get_conversation`, `threads_reply_to_thread`.

Источники: [README](https://github.com/quinnjr/threads-mcp/blob/d72ef08bf8a64ff20cc293a9e68c509c6af0186b/README.md); [ключевой файл](https://github.com/quinnjr/threads-mcp/blob/d72ef08bf8a64ff20cc293a9e68c509c6af0186b/src/server.ts); [клиент или контекст](https://github.com/quinnjr/threads-mcp/blob/d72ef08bf8a64ff20cc293a9e68c509c6af0186b/src/client/threads-client.ts).

Статический анализ локальной копии; код и тесты не запускались, доступность сервиса и работа с аккаунтом не проверены.
