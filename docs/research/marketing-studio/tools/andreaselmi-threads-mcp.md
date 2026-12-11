# andreaselmi/threads-mcp

Проверен локальный commit `322f4e6c3ed111e2095a686bb3b9ce04546d89f4`. Лицензия: MIT ([текст](https://github.com/andreaselmi/threads-mcp/blob/322f4e6c3ed111e2095a686bb3b9ce04546d89f4/LICENSE)).

**Канал и доступ.** Threads Graph API, MCP stdio; статический long-lived bearer token из окружения.

| Заявление | Факт в исходниках / граница проверки |
| --- | --- |
| README: публикация с обработкой контейнеров | Клиент создаёт контейнер, опрашивает его состояние и затем публикует; опубликованность сети не проверена. |

**Надёжность.** Клиент переводит ошибки в сообщения и tool isError; ожидание статуса контейнера ограничено. Полный автоматический сбор страниц, сетевые retries и автоматический refresh токена не обнаружены.

**Для Studio.** Удобен небольшой контракт для text/container; добавить жизненный цикл токена, курсоры, идемпотентность и надёжную обработку 429.

## Операции

- [src/server.ts](https://github.com/andreaselmi/threads-mcp/blob/322f4e6c3ed111e2095a686bb3b9ce04546d89f4/src/server.ts): `threads_whoami`, `threads_publish_text`, `threads_publish_container`, `threads_list_posts`, `threads_post_insights`, `threads_publishing_limit`.

Источники: [README](https://github.com/andreaselmi/threads-mcp/blob/322f4e6c3ed111e2095a686bb3b9ce04546d89f4/README.md); [ключевой файл](https://github.com/andreaselmi/threads-mcp/blob/322f4e6c3ed111e2095a686bb3b9ce04546d89f4/src/server.ts); [клиент или контекст](https://github.com/andreaselmi/threads-mcp/blob/322f4e6c3ed111e2095a686bb3b9ce04546d89f4/src/client.ts).

Статический анализ локальной копии; код и тесты не запускались, доступность сервиса и работа с аккаунтом не проверены.
