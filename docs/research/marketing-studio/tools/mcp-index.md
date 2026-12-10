# MCP и API: индекс

Статический разбор зафиксированных локальных копий. Ни один код не запускался; live-доступность, лицензии сервисов и текущие возможности API отдельно не проверены.

| Проект | Тип | Commit |
| --- | --- | --- |
| [exileum/meta-mcp](exileum-meta-mcp.md) | Instagram и Threads: Graph API | `3187267f9864` |
| [andreaselmi/threads-mcp](andreaselmi-threads-mcp.md) | Threads Graph API, MCP stdio | `322f4e6c3ed1` |
| [bintangtimurlangit/threads-mcp](bintangtimurlangit-threads-mcp.md) | Threads через браузерную сессию: чтение использует GraphQL приложения и встроенные SSR-данные; запись управляет UI; изменённый CloakBrowser | `2d22286ef94a` |
| [SvetimFM/threads-mcp-server](svetimfm-threads-mcp-server.md) | Threads Graph API | `1cf4d9ae94d6` |
| [quinnjr/threads-mcp](quinnjr-threads-mcp.md) | Threads Graph API и MCP stdio | `d72ef08bf8a6` |
| [junhoyeo/threads-api](junhoyeo-threads-api.md) | Архивный неофициальный Threads API, мобильные/private endpoints и логин | `88d9e5087021` |
| [fbsamples/threads_api](fbsamples-threads_api.md) | Официальный пример Meta Threads Graph API, веб-приложение Express, не MCP. OAuth authorization code и сессионное состояние. | `358a5ab66e3a` |
| [pawlek/threads-plugin](pawlek-threads-plugin.md) | Threads for Claude: внешний сервер threads-mcp.app/mcp, Streamable HTTP и OAuth по заявлению авторов. В репозитории только инструкции и MCP-конфигурация | `d04f83c387db` |
| [postoncehq/threads-mcp](postoncehq-threads-mcp.md) | Hosted PostOnce MCP (Streamable HTTP), авторизация через сервис | `bca795018fda` |

## Выводы для универсальной Studio

- Для официальных интеграций первичный образец — fbsamples; exileum даёт широкий каталог обработчиков, а компактный andreaselmi — узкий. Это кандидаты для изучения, не подтверждение готовности к production.
- Pawlek и PostOnce предоставляют клиентские инструкции для чужих серверов: backend, политика хранения и фактические схемы не видны. PostOnce заявляет отложенную публикацию; Pawlek описывает план без расписания — это различие сервисов, не универсальный факт о платформе.
- Bintang использует браузер и private GraphQL; junhoyeo — архивная private API-библиотека. Не считать их официальными или активными адаптерами.
- В собственной архитектуре нужны отдельные capabilities по платформе и аккаунту, надёжное хранение OAuth, управляемое обновление токенов, курсоры, идемпотентные публикации, нормализация ошибок и проверка подписей webhook.
- Проверка права на использование: MIT не заменяет проверку условий платформы; Meta sample имеет отдельную ограниченную лицензию; у pawlek отдельного LICENSE нет.
