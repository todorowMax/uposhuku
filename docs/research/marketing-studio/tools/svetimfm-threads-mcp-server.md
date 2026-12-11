# SvetimFM/threads-mcp-server

Проверен локальный commit `1cf4d9ae94d6cae04fd22b8db081d3fca77298ac`. Лицензия: MIT ([текст](https://github.com/SvetimFM/threads-mcp-server/blob/1cf4d9ae94d6cae04fd22b8db081d3fca77298ac/LICENSE)).

**Канал и доступ.** Threads Graph API; MCP stdio. OAuth helper обменивает токены и сохраняет в локальный env, сервер выбирает primary/mirror аккаунты.

| Заявление | Факт в исходниках / граница проверки |
| --- | --- |
| README заявляет webhook и multi-account | Код поддерживает два аккаунта и webhook-приёмник; это не доказательство production-ready безопасности. |

**Надёжность.** API возвращает ошибки HTTP с телом; автоматические retry/refresh и полный обход курсоров не обнаружены. Webhook проверяет challenge token, но в обработчике POST проверка подписи не обнаружена; очередь локальная.

**Для Studio.** Интересны сводки и группировка аккаунтов; до production необходимы проверка подписи вебхука, долговечное хранение, OAuth state, безопасное хранение токенов и ограничение повторов.

## Операции

- [src/index.ts](https://github.com/SvetimFM/threads-mcp-server/blob/1cf4d9ae94d6cae04fd22b8db081d3fca77298ac/src/index.ts): `threads_list_accounts`, `threads_get_profile`, `threads_get_posts`, `threads_get_post_insights`, `threads_get_account_insights`, `threads_get_replies`, `threads_get_my_replies`, `threads_create_post`, `threads_publishing_limit`, `threads_batch_insights`, `threads_create_thread`, `threads_get_events`, `threads_setup_webhooks`, `threads_poll_account`, `threads_daily_digest`.

Источники: [README](https://github.com/SvetimFM/threads-mcp-server/blob/1cf4d9ae94d6cae04fd22b8db081d3fca77298ac/README.md); [ключевой файл](https://github.com/SvetimFM/threads-mcp-server/blob/1cf4d9ae94d6cae04fd22b8db081d3fca77298ac/src/index.ts); [клиент или контекст](https://github.com/SvetimFM/threads-mcp-server/blob/1cf4d9ae94d6cae04fd22b8db081d3fca77298ac/src/threads-api.ts).

Статический анализ локальной копии; код и тесты не запускались, доступность сервиса и работа с аккаунтом не проверены.
