# Umami — статический разбор

Срез 05.12.2026: [umami-software/umami](https://github.com/umami-software/umami/tree/71b7be542490e6b7b342e4cf6873af592fbc1833), SHA `71b7be542490e6b7b342e4cf6873af592fbc1833`. Исходники изучены локально; проект не запускался.

## Что найдено
[Схема приёма](https://github.com/umami-software/umami/blob/71b7be542490e6b7b342e4cf6873af592fbc1833/src/app/api/send/request-schema.ts) допускает сайт, URL, referrer, имя события, время и структурированные данные. [Attribution endpoint](https://github.com/umami-software/umami/blob/71b7be542490e6b7b342e4cf6873af592fbc1833/src/app/api/websites/%5BwebsiteId%5D/attribution/route.ts) проверяет право просмотра сайта и применяет фильтры. Это свидетельство кода, не доказательство корректной атрибуции реальных заказов. В дереве есть и дополнительные модули: ошибки, session replay, heatmap и ClickHouse-миграции; доступность и конфигурацию каждого не проверяли.

## Лицензия и затраты
[LICENSE](https://github.com/umami-software/umami/blob/71b7be542490e6b7b342e4cf6873af592fbc1833/LICENSE) — MIT; зависимости и сторонние материалы проверять отдельно. [README](https://github.com/umami-software/umami/blob/71b7be542490e6b7b342e4cf6873af592fbc1833/README.md) указывает Node и PostgreSQL, [compose](https://github.com/umami-software/umami/blob/71b7be542490e6b7b342e4cf6873af592fbc1833/docker-compose.yml) — сервер и базу. Обслуживание, хранение, резервные копии и сеть стоят ресурсов; cloud-тарифы и различия hosted-функций не исследованы. Отсутствие cookies в описании проекта само по себе не доказывает соблюдение требований для конкретной установки.

## Для Studio
Предпочтителен read-only адаптер агрегатов с workspace/site, временным окном и источником; отдельно привязать подтверждённое событие создания задачи к продуктовой базе, не выдавая просмотр страницы за заказ. Контракт событий и приватность нужны до внедрения трекера; API и реальная полнота данных не проверены.

Проверены выбранные файлы, не весь проект; конфигурация, доступность API, тарифы, лимиты и фактическая работа не проверены. Код не переносится.
