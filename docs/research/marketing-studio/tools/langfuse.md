# Langfuse — статический разбор

Срез 05.12.2026: [langfuse/langfuse](https://github.com/langfuse/langfuse/tree/3f5a1bec99be5aadb5b46d95e91bd380faf77052), SHA `3f5a1bec99be5aadb5b46d95e91bd380faf77052`. Исходники изучены локально; проект не запускался.

## Что найдено
[Datasets](https://github.com/langfuse/langfuse/tree/3f5a1bec99be5aadb5b46d95e91bd380faf77052/web/src/features/datasets), [evaluations](https://github.com/langfuse/langfuse/tree/3f5a1bec99be5aadb5b46d95e91bd380faf77052/worker/src/features/evaluation) и [завершение оценки](https://github.com/langfuse/langfuse/blob/3f5a1bec99be5aadb5b46d95e91bd380faf77052/worker/src/features/evaluation/evalCompletion.ts) показывают связь evaluation job, trace, score и ошибки сохранения. Завершение может иметь ноль scores, поэтому успех job не равен качественной оценке. [MCP README](https://github.com/langfuse/langfuse/blob/3f5a1bec99be5aadb5b46d95e91bd380faf77052/web/src/features/mcp/README.md) описывает project-scoped ключ и изменяемые инструменты: обнаруживать доступные схемы при подключении, не предполагать стабильный набор.

## Лицензия и затраты
[LICENSE](https://github.com/langfuse/langfuse/blob/3f5a1bec99be5aadb5b46d95e91bd380faf77052/LICENSE) — MIT вне перечисленных EE путей; [EE license](https://github.com/langfuse/langfuse/blob/3f5a1bec99be5aadb5b46d95e91bd380faf77052/ee/LICENSE) коммерческая. Например, [access audit log и admin API](https://github.com/langfuse/langfuse/tree/3f5a1bec99be5aadb5b46d95e91bd380faf77052/web/src/ee/features) находятся в EE; не обещаем их в OSS. [Compose](https://github.com/langfuse/langfuse/blob/3f5a1bec99be5aadb5b46d95e91bd380faf77052/docker-compose.yml) включает web/worker, Postgres, ClickHouse, Redis и объектное хранилище. LLM-as-judge добавляет расход модели и передачу данных; цены и доступ к модели зависят от выбранного провайдера.

## Для Studio
Сначала локальный размеченный контрольный набор и версия решения, ручная оценка и метрики пропусков из token-economy. Интеграцию Langfuse рассмотреть при реальной потребности в трассировке; не считать judge истиной и не предполагать, что личная подписка агента предоставляет API или автоматическую телеметрию. Удалять/редактировать чувствительные данные перед внешней передачей.

Проверены выбранные файлы, не весь проект; конфигурация, доступность API, тарифы, лимиты и фактическая работа не проверены. Код не переносится.
