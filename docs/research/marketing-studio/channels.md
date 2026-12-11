# Каналы: что найдено и что это означает

05.12.2026. Сводка **исходников и документации**, не протестированных подключений. Сам факт наличия канала в publisher не доказывает поиск чужих запросов, получение всех комментариев или DM. Детальный список всех 36 файлов Postiz/трёх адаптеров Mixpost — [матрица](publishers-channel-matrix.md).

| Канал / группа | Публикация / собственные данные | Поиск и наблюдение | Решение для первого Findlyfy-пилота |
|---|---|---|---|
| Threads | Postiz, Meta MCP; Meta API и web intent с разными условиями | keyword search после нужного approval, mentions/replies отдельно; hosted Hukny/Prospy/Tebar | Первый канал по выбору Макса; manual capture до проверки доступа |
| Instagram / Facebook Pages | Postiz automation, Tebar inbox, Activepieces зарегистрированные действия | Свои комментарии/DM зависят от scopes; не глобальный поиск всех групп/постов | Собственные аккаунты и входящие — возможный второй этап |
| Telegram | Postiz/bot piece публикации; уведомления | Zapyt заявляет поиск публичных групп через сессию; RSSHub отдельные маршруты | Небольшой партнёрский тест в согласованном сообществе, не массовый сбор |
| Reddit | Postiz публикация; Activepieces search/comments/subreddit rules | Prospy заявляет listening, API доступ отдельно проверяется | Исследование тем и участие в подходящем сообществе; не обязательный канал украинского спроса |
| X / Bluesky / Mastodon | Postiz; Mixpost Lite X/Mastodon; Activepieces Bluesky search/thread | Зависит от API/инстанса; RSSHub маршруты, Prospy часть каналов | Кандидаты по фактической аудитории следующего продукта |
| LinkedIn | Postiz personal/page, Activepieces, hosted publishers | Prospy заявляет сбор; способ платформенного доступа не установлен | Для делового сегмента/партнёров после проверки спроса |
| YouTube | Postiz, n8n upload; Activepieces чтение/поиск/комментарии/субтитры, upload в его registry не найден | RSSHub, yt-dlp метаданные/доступные субтитры, Prospy | Реальные заготовки есть; сейчас изучение вопросов/тем, производство видео позднее |
| TikTok | Postiz direct/upload modes, Tebar; не все modes заканчивают публикацию автоматически | RSSHub маршруты, yt-dlp extractor, Prospy заявляет listening | Не выдуманная интеграция, но live-доступ и польза Findlyfy не доказаны; позже |
| Pinterest / Google Business Profile | Postiz adapters; Pinterest/Google pieces | Поддержку listening из publisher не выводим | При иной визуальной/локальной аудитории |
| Сайты / RSS / поисковики | WordPress, Medium, Dev.to, Hashnode в Postiz; RSS/Google Search Console pieces | Crawlee/Crawl4AI/Firecrawl/RSSHub; доступ и покрытие разные | Ручной импорт знаний продукта и материалов; SEO по реальным запросам позднее |
| Email / сообщества / остальные | Postiz Listmonk, Discord, Slack, Lemmy, Nostr, Tumblr и другие зарегистрированные adapters | Полноту чтения эти adapters не устанавливают | Сохранены в каталоге, не обязательные зависимости MVP |

Основания по строкам: [Postiz](tools/postiz.md), [Mixpost](tools/mixpost.md), [Activepieces](tools/activepieces.md), [n8n](tools/n8n.md), [сбор данных](collection.md), [hosted](tools/hosted-index.md), [Meta API](../threads/03-api.md). Единичные необычные adapters, такие как Twitch/Kick, могут менять параметры канала вместо обычной публикации; имя метода `post` не переопределяет реальную операцию.

## Матрица доступа, которую заполним перед адаптером

Для каждой операции фиксируем `provider + account type + own/foreign content + scope/access level + method + checked_at + evidence + status`. Статусы: unknown, unavailable, limited, verified. В UI это отдельные причины, а не «0 результатов». Примеры проверки: поиск своего и чужого тестового поста; доступная глубина ветки; отказ без scope; отправка ручным intent; подтверждение фактического результата.

До таких проверок ни один канал в этой таблице не имеет статуса live verified для аккаунтов Макса. Новые публичные функции приложения соцсети не автоматически становятся возможностями API. При выборе канала сравниваем реальных заказчиков, стоимость полезного разговора по времени, возможность помочь и доступ к источнику; число adapters само по себе не является маркетинговым аргументом.
