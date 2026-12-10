# bintangtimurlangit/threads-mcp

Проверен локальный commit `2d22286ef94a31e699c0a7477f450f4fe48009c7`. Лицензия: MIT ([текст](https://github.com/bintangtimurlangit/threads-mcp/blob/2d22286ef94a31e699c0a7477f450f4fe48009c7/LICENSE)).

**Канал и доступ.** Threads через браузерную сессию: чтение перехватывает GraphQL приложения, запись управляет UI; это не официальный Graph API. MCP stdio.

| Заявление | Факт в исходниках / граница проверки |
| --- | --- |
| README описывает управление Threads | Реализация зависит от интерфейса и частных ответов веб-приложения; совместимость может измениться. |

**Надёжность.** Сигнализирует о rate limit и рекомендует ожидание; курсоры зависят от полученной структуры и UI. Scheduler возвращает незавершённые после сбоя задачи в pending: при неопределённом исходе публикации возможен дубль; локальный rate limiter есть; полноценный OAuth token refresh не применяется, хранится браузерная сессия. Автоматический сетевой retry не установлен.

**Для Studio.** Список сценариев ценен для исследования UX; не брать браузерную сессию как основной адаптер, предусмотреть согласие, секретность сессии и риск изменений UI.

## Операции

- [src/tools/doctor.ts](https://github.com/bintangtimurlangit/threads-mcp/blob/2d22286ef94a31e699c0a7477f450f4fe48009c7/src/tools/doctor.ts): `doctor`.
- [src/tools/read.ts](https://github.com/bintangtimurlangit/threads-mcp/blob/2d22286ef94a31e699c0a7477f450f4fe48009c7/src/tools/read.ts): `whoami`, `get_profile`, `get_user_threads`, `get_thread`, `get_thread_replies`, `get_timeline`, `search`, `get_notifications`, `get_followers`, `get_following`.
- [src/tools/schedule.ts](https://github.com/bintangtimurlangit/threads-mcp/blob/2d22286ef94a31e699c0a7477f450f4fe48009c7/src/tools/schedule.ts): `schedule_thread`, `list_scheduled`, `cancel_scheduled`.
- [src/tools/write.ts](https://github.com/bintangtimurlangit/threads-mcp/blob/2d22286ef94a31e699c0a7477f450f4fe48009c7/src/tools/write.ts): `create_thread`, `reply_to_thread`, `like_thread`, `repost_thread`, `quote_thread`, `follow_user`, `delete_thread`, `unlike_thread`, `unrepost_thread`, `unfollow_user`.

Источники: [README](https://github.com/bintangtimurlangit/threads-mcp/blob/2d22286ef94a31e699c0a7477f450f4fe48009c7/README.md); [ключевой файл](https://github.com/bintangtimurlangit/threads-mcp/blob/2d22286ef94a31e699c0a7477f450f4fe48009c7/src/browser/session.ts); [клиент или контекст](https://github.com/bintangtimurlangit/threads-mcp/blob/2d22286ef94a31e699c0a7477f450f4fe48009c7/src/api/client.ts).

[Scheduler и восстановление задач](https://github.com/bintangtimurlangit/threads-mcp/blob/2d22286ef94a31e699c0a7477f450f4fe48009c7/src/scheduler.ts).

Статический анализ локальной копии; код и тесты не запускались, доступность сервиса и работа с аккаунтом не проверены.
