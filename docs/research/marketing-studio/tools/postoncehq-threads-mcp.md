# postoncehq/threads-mcp

Проверен локальный commit `bca795018fda832c5faaeccaecbee20975edf8f1`. Лицензия: MIT ([текст](https://github.com/postoncehq/threads-mcp/blob/bca795018fda832c5faaeccaecbee20975edf8f1/LICENSE)).

**Канал и доступ.** Hosted PostOnce MCP (Streamable HTTP), авторизация через сервис; репозиторий содержит инструкции skills и конфиги, исходников backend нет. README заявляет официальные API.

| Заявление | Факт в исходниках / граница проверки |
| --- | --- |
| README заявляет публикацию и планирование через official API | Код backend отсутствует; docs сами предупреждают об обрезке текста и отброшенных медиа без ошибки. |

**Надёжность.** Согласно skill, необходимо смотреть capabilities и media_requirements; планирование через publish_at. Пагинация, обработка ошибок, retry и token refresh сервиса не подтверждаются этими файлами.

**Для Studio.** Полезны capabilities per account, per-target content_override, сценарии calendar/upload; защититься от тихой потери данных явной валидацией.

## Операции

Skills: `postonce`, `threads-post-writer`, `threads-content-calendar`, `threads-crosspost-adapter`, `threads-bio-generator`. В инструкциях упомянуты `list_accounts`, `list_active_accounts`, `create_post`, `create_draft`, `get_post`, `list_posts`, `update_post`, `cancel_post`, `create_upload_url`, `get_media`, `upload_media_from_path`, `create_media_post_from_path`, `create_tiktok_draft_from_path`, `create_workflow`, `get_workflow`, `list_workflows`, `update_workflow`; наличие и точные схемы на сервере не проверены.
- [postonce](https://github.com/postoncehq/threads-mcp/blob/bca795018fda832c5faaeccaecbee20975edf8f1/skills/postonce/SKILL.md)
- [threads-bio-generator](https://github.com/postoncehq/threads-mcp/blob/bca795018fda832c5faaeccaecbee20975edf8f1/skills/threads-bio-generator/SKILL.md)
- [threads-content-calendar](https://github.com/postoncehq/threads-mcp/blob/bca795018fda832c5faaeccaecbee20975edf8f1/skills/threads-content-calendar/SKILL.md)
- [threads-crosspost-adapter](https://github.com/postoncehq/threads-mcp/blob/bca795018fda832c5faaeccaecbee20975edf8f1/skills/threads-crosspost-adapter/SKILL.md)
- [threads-post-writer](https://github.com/postoncehq/threads-mcp/blob/bca795018fda832c5faaeccaecbee20975edf8f1/skills/threads-post-writer/SKILL.md)

Источники: [README](https://github.com/postoncehq/threads-mcp/blob/bca795018fda832c5faaeccaecbee20975edf8f1/README.md); [ключевой файл](https://github.com/postoncehq/threads-mcp/blob/bca795018fda832c5faaeccaecbee20975edf8f1/README.md); [клиент или контекст](https://github.com/postoncehq/threads-mcp/blob/bca795018fda832c5faaeccaecbee20975edf8f1/skills/postonce/SKILL.md).

Статический анализ локальной копии; код и тесты не запускались, доступность сервиса и работа с аккаунтом не проверены.
