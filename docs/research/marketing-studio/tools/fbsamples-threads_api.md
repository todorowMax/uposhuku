# fbsamples/threads_api

Проверен локальный commit `358a5ab66e3ab8aa642f2d9ed0047a2b666625fd`. Лицензия: Meta Platform SDK license: разрешение ограничено использованием в связи с веб-сервисами и API Facebook; прочитать полный текст ([текст](https://github.com/fbsamples/threads_api/blob/358a5ab66e3ab8aa642f2d9ed0047a2b666625fd/LICENSE)).

**Канал и доступ.** Официальный пример Meta Threads Graph API, веб-приложение Express, не MCP. OAuth authorization code и сессионное состояние.

| Заявление | Факт в исходниках / граница проверки |
| --- | --- |
| README демонстрирует API | Код — пример веб-приложения с маршрутами и интерфейсом, а не готовый многоарендный сервис Studio. |

**Надёжность.** OAuth state одноразовый, есть CSRF-защита и cursor next/previous с сохранением фильтров; сообщения ошибок представлены в UI. Автоматический retry и token refresh не обнаружены при просмотре основного файла. Тесты есть, не запускались.

**Для Studio.** Основной первичный референс контрактов и безопасной обработки контейнеров, ошибок и OAuth; не считать sample production-ready, лицензию учитывать отдельно.

## Операции

Маршруты: `GET /`, `GET /login`, `GET /callback`, `GET /account`, `GET /userInsights`, `GET /publishingLimit`, `GET /upload`, `POST /repost`, `POST /upload`, `GET /publish/:containerId`, `GET /container/status/:containerId`, `POST /publish`, `GET /threads/:threadId`, `GET /threads`, `POST /threads/:threadId/delete`, `GET /replies`, `GET /threads/:threadId/replies`, `GET /threads/:threadId/conversation`, `POST /manage_reply/:replyId`, `GET /threads/:threadId/insights`, `GET /mentions`, `GET /debug`, `GET /locationDetails`, `GET /locationSearch`, `GET /keywordSearch`, `POST /logout`, `GET /oEmbed`, `GET /profileLookup`. MCP tools нет.

Источники: [README](https://github.com/fbsamples/threads_api/blob/358a5ab66e3ab8aa642f2d9ed0047a2b666625fd/README.md); [ключевой файл](https://github.com/fbsamples/threads_api/blob/358a5ab66e3ab8aa642f2d9ed0047a2b666625fd/src/index.js); [клиент или контекст](https://github.com/fbsamples/threads_api/blob/358a5ab66e3ab8aa642f2d9ed0047a2b666625fd/README.md).

Статический анализ локальной копии; код и тесты не запускались, доступность сервиса и работа с аккаунтом не проверены.
