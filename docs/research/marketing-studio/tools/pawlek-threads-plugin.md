# pawlek/threads-plugin

Проверен локальный commit `d04f83c387dbe5a8355fa939ff2c0a2f39e41685`. Лицензия: LICENSE в репозитории отсутствует; отдельного файла лицензии в копии нет.

**Канал и доступ.** Threads for Claude: внешний сервер threads-mcp.app/mcp, Streamable HTTP и OAuth по заявлению авторов. В репозитории только инструкции и MCP-конфигурация; backend вне репозитория.

| Заявление | Факт в исходниках / граница проверки |
| --- | --- |
| README: server tools, аудит, публикация | Тексты команд действительно вызывают имена tools, но сервер и его обработчики здесь отсутствуют; нельзя подтвердить реализацию, метрики, хранение токенов или пределы. |

**Надёжность.** Пагинация, ошибки, retry, refresh, официальный/private backend не проверяемы по этой копии. README утверждает, что token остаётся на сервере; независимо не проверено.

**Для Studio.** Взять структуру workflow: voice, основанный на данных аудит, раздельное подтверждение публичных действий; реализовать собственный backend и проверяемые контракты.

## Операции

Команды: `/threads:write-post`, `/threads:reply-to-replies`, `/threads:audit-posts`, `/threads:plan-week`. Skills: `threads`, `threads-writing`, `threads-audit`. Все они — инструкции к стороннему серверу, не локальные реализации.

Упомянутые в инструкциях server operations: `threads_get_profile`, `threads_audit_posts`, `threads_list_posts`, `threads_check_draft`, `threads_list_accounts`, `threads_create_post`, `threads_create_thread`, `threads_get_replies`, `threads_get_activity`, `threads_get_mentions`, `threads_reply`, `threads_hide_reply`, `threads_keyword_search`, `threads_profile_lookup`, `threads_publish_container`, `threads_create_carousel`, `threads_delete_post`, `threads_get_posts_insights`, `threads_get_post_insights`, `threads_get_account_insights`; это не проверенный полный server inventory.
- [Команда audit-posts](https://github.com/pawlek/threads-plugin/blob/d04f83c387dbe5a8355fa939ff2c0a2f39e41685/plugins/threads/commands/audit-posts.md)
- [Команда plan-week](https://github.com/pawlek/threads-plugin/blob/d04f83c387dbe5a8355fa939ff2c0a2f39e41685/plugins/threads/commands/plan-week.md)
- [Команда reply-to-replies](https://github.com/pawlek/threads-plugin/blob/d04f83c387dbe5a8355fa939ff2c0a2f39e41685/plugins/threads/commands/reply-to-replies.md)
- [Команда write-post](https://github.com/pawlek/threads-plugin/blob/d04f83c387dbe5a8355fa939ff2c0a2f39e41685/plugins/threads/commands/write-post.md)
- [Skill threads](https://github.com/pawlek/threads-plugin/blob/d04f83c387dbe5a8355fa939ff2c0a2f39e41685/plugins/threads/skills/threads/SKILL.md)
- [Skill threads-audit](https://github.com/pawlek/threads-plugin/blob/d04f83c387dbe5a8355fa939ff2c0a2f39e41685/plugins/threads/skills/threads-audit/SKILL.md)
- [Skill threads-writing](https://github.com/pawlek/threads-plugin/blob/d04f83c387dbe5a8355fa939ff2c0a2f39e41685/plugins/threads/skills/threads-writing/SKILL.md)

Источники: [README](https://github.com/pawlek/threads-plugin/blob/d04f83c387dbe5a8355fa939ff2c0a2f39e41685/README.md); [ключевой файл](https://github.com/pawlek/threads-plugin/blob/d04f83c387dbe5a8355fa939ff2c0a2f39e41685/README.md); [клиент или контекст](https://github.com/pawlek/threads-plugin/blob/d04f83c387dbe5a8355fa939ff2c0a2f39e41685/plugins/threads/.mcp.json).

Статический анализ локальной копии; код и тесты не запускались, доступность сервиса и работа с аккаунтом не проверены.
