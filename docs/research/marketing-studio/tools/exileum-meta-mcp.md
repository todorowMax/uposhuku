# exileum/meta-mcp

Проверен локальный commit `3187267f98643bb205f5013c71b849e722fd8814`. Лицензия: MIT ([текст](https://github.com/exileum/meta-mcp/blob/3187267f98643bb205f5013c71b849e722fd8814/LICENSE)).

**Канал и доступ.** Instagram и Threads: Graph API; локальный MCP stdio и HTTP. Передаваемые токены; есть отдельные exchange/refresh tools.

| Заявление | Факт в исходниках / граница проверки |
| --- | --- |
| README обещает широкий охват Meta | Реально handlers покрывают Instagram, Threads и Meta auth; других рекламных каналов не обнаружено. |

**Надёжность.** Клиент обрабатывает ошибки Meta и retries временных ошибок с backoff и Retry-After; общий retry-цикл распространяется также на write-запросы, поэтому при неоднозначном исходе есть риск повторной операции; refresh вызывается отдельным tool, не считать его автоматическим. List handlers принимают cursors; автоматический обход всех страниц не подтверждён. Публикация через контейнеры, тесты клиента существуют.

**Для Studio.** Полезны единые схемы и каталог операций; для Studio нужны изоляция аккаунтов и токенов, нормализация ошибок, защита от повторной публикации и проверка разрешений.

## Операции

- [src/tools/instagram/comments.ts](https://github.com/exileum/meta-mcp/blob/3187267f98643bb205f5013c71b849e722fd8814/src/tools/instagram/comments.ts): `ig_get_comments`, `ig_get_comment`, `ig_post_comment`, `ig_get_replies`, `ig_reply_to_comment`, `ig_hide_comment`, `ig_delete_comment`.
- [src/tools/instagram/hashtags.ts](https://github.com/exileum/meta-mcp/blob/3187267f98643bb205f5013c71b849e722fd8814/src/tools/instagram/hashtags.ts): `ig_search_hashtag`, `ig_get_hashtag`, `ig_get_hashtag_recent`, `ig_get_hashtag_top`.
- [src/tools/instagram/media.ts](https://github.com/exileum/meta-mcp/blob/3187267f98643bb205f5013c71b849e722fd8814/src/tools/instagram/media.ts): `ig_get_media_list`, `ig_get_media`, `ig_delete_media`, `ig_get_media_insights`, `ig_toggle_comments`.
- [src/tools/instagram/mentions.ts](https://github.com/exileum/meta-mcp/blob/3187267f98643bb205f5013c71b849e722fd8814/src/tools/instagram/mentions.ts): `ig_get_mentioned_comment`, `ig_get_tagged_media`.
- [src/tools/instagram/messaging.ts](https://github.com/exileum/meta-mcp/blob/3187267f98643bb205f5013c71b849e722fd8814/src/tools/instagram/messaging.ts): `ig_get_conversations`, `ig_get_messages`, `ig_send_message`, `ig_get_message`.
- [src/tools/instagram/profile.ts](https://github.com/exileum/meta-mcp/blob/3187267f98643bb205f5013c71b849e722fd8814/src/tools/instagram/profile.ts): `ig_get_profile`, `ig_get_account_insights`, `ig_business_discovery`, `ig_get_collaboration_invites`, `ig_respond_collaboration_invite`.
- [src/tools/instagram/publishing.ts](https://github.com/exileum/meta-mcp/blob/3187267f98643bb205f5013c71b849e722fd8814/src/tools/instagram/publishing.ts): `ig_publish_photo`, `ig_publish_video`, `ig_publish_carousel`, `ig_publish_reel`, `ig_publish_story`, `ig_get_container_status`.
- [src/tools/meta/auth.ts](https://github.com/exileum/meta-mcp/blob/3187267f98643bb205f5013c71b849e722fd8814/src/tools/meta/auth.ts): `meta_exchange_token`, `meta_refresh_token`, `meta_debug_token`, `meta_get_app_info`, `meta_subscribe_webhook`, `meta_get_webhook_subscriptions`.
- [src/tools/threads/insights.ts](https://github.com/exileum/meta-mcp/blob/3187267f98643bb205f5013c71b849e722fd8814/src/tools/threads/insights.ts): `threads_get_post_insights`, `threads_get_user_insights`.
- [src/tools/threads/media.ts](https://github.com/exileum/meta-mcp/blob/3187267f98643bb205f5013c71b849e722fd8814/src/tools/threads/media.ts): `threads_get_posts`, `threads_get_post`, `threads_search_posts`.
- [src/tools/threads/mentions.ts](https://github.com/exileum/meta-mcp/blob/3187267f98643bb205f5013c71b849e722fd8814/src/tools/threads/mentions.ts): `threads_get_mentions`.
- [src/tools/threads/profile.ts](https://github.com/exileum/meta-mcp/blob/3187267f98643bb205f5013c71b849e722fd8814/src/tools/threads/profile.ts): `threads_get_profile`.
- [src/tools/threads/publishing.ts](https://github.com/exileum/meta-mcp/blob/3187267f98643bb205f5013c71b849e722fd8814/src/tools/threads/publishing.ts): `threads_publish_text`, `threads_publish_image`, `threads_publish_video`, `threads_publish_carousel`, `threads_delete_post`, `threads_get_container_status`, `threads_get_publishing_limit`, `threads_repost`, `threads_search_locations`.
- [src/tools/threads/replies.ts](https://github.com/exileum/meta-mcp/blob/3187267f98643bb205f5013c71b849e722fd8814/src/tools/threads/replies.ts): `threads_get_replies`, `threads_reply`, `threads_hide_reply`, `threads_unhide_reply`.

Источники: [README](https://github.com/exileum/meta-mcp/blob/3187267f98643bb205f5013c71b849e722fd8814/README.md); [ключевой файл](https://github.com/exileum/meta-mcp/blob/3187267f98643bb205f5013c71b849e722fd8814/src/register-all.ts); [клиент или контекст](https://github.com/exileum/meta-mcp/blob/3187267f98643bb205f5013c71b849e722fd8814/src/services/meta-client.ts).

Статический анализ локальной копии; код и тесты не запускались, доступность сервиса и работа с аккаунтом не проверены.
