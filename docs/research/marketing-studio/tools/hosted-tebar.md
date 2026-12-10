# Tebar

Проверено 05.12.2026 по публичной документации; без входа и проверки исполнения. Hosted backend: лицензия не установлена.

- **Каналы и публикация:** Instagram, Facebook Pages, Threads, TikTok, YouTube, LinkedIn, X, Telegram, Discord, Pinterest. Календарь, мультимедиа, разные тексты для аккаунтов и статусы по каждой цели; для TikTok есть отправка черновика в приложение. [Posts API](https://docs.tebar.app/en/api/posts/), [ограничения по сетям](https://docs.tebar.app/batasan/). YouTube поддерживает видео и Shorts; общая квота приложения и до 10 загрузок в день на аккаунт Tebar, очередь ждёт сброса. [YouTube](https://docs.tebar.app/en/youtube/).
- **Search:** публичный поиск Threads по слову/теме, Top/Recent, типу, сохранённый запрос в браузере, контекст и ответ. Максимум 25 результатов, пагинации нет; сохранённое не обещано синхронизировать. [Feed](https://docs.tebar.app/en/feed/).
- **Inbox:** Instagram DM и Facebook Messenger, а также комментарии; не следует считать все площадки универсальным DM inbox. Доступ и разрешения ограничены тарифом и платформой. [Inbox API](https://docs.tebar.app/en/api/inbox/).
- **Analytics:** account/post показатели Instagram, Facebook, Threads, TikTok и YouTube; наборы метрик и задержки различаются. LinkedIn, X и Pinterest указаны как недоступные, Telegram и Discord — без статистики. [Статистика](https://docs.tebar.app/statistik/).
- **Automation:** Instagram comment-to-DM, ключевые слова и истории; комментарии и модерация на других площадках по их возможностям. У сервиса есть собственные лимиты, пропуски и история причин; это не гарантия безопасности аккаунта. [Automations](https://docs.tebar.app/en/automations/).
- **AI / MCP:** задокументированы подключение MCP с выбором прав и создание автоматизаций агентом; API и MCP зависят от тарифа. [Connect AI](https://docs.tebar.app/en/claude/), [тарифы](https://docs.tebar.app/en/paket/).
- **Доступ и данные:** документированы REST API, OAuth/подключения платформ и webhooks; это заявления сервиса, не аудит всех интеграций. Выгрузка всего workspace и право собственности на все данные отдельно не установлены. При отключении YouTube сервис заявляет удаление локально сохранённых данных YouTube, опубликованные видео остаются. [YouTube](https://docs.tebar.app/en/youtube/), [webhooks](https://docs.tebar.app/en/api/webhook/).

**Идея для Studio:** разделить поиск чужих разговоров, свой inbox и публикации, а также фиксировать отдельный результат каждого канала и причину пропуска автоматизации.
