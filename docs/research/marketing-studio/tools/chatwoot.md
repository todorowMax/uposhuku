# Chatwoot — статический разбор

Срез 05.12.2026: [chatwoot/chatwoot](https://github.com/chatwoot/chatwoot/tree/c9204f1e8481c1b4268f26751048e1e8c897b675), SHA `c9204f1e8481c1b4268f26751048e1e8c897b675`. Исходники изучены локально; проект не запускался.

## Что найдено
[Модели каналов](https://github.com/chatwoot/chatwoot/tree/c9204f1e8481c1b4268f26751048e1e8c897b675/app/models/channel): API, email, Facebook Page, Instagram, LINE, SMS, Telegram, TikTok, Twilio SMS, Twitter, web widget и WhatsApp. Наличие модели не подтверждает подключение, текущие права провайдера или все операции. [Conversation](https://github.com/chatwoot/chatwoot/blob/c9204f1e8481c1b4268f26751048e1e8c897b675/app/models/conversation.rb) связывает account, inbox, contact, status, assignee и активность. [Контроллер сообщений](https://github.com/chatwoot/chatwoot/blob/c9204f1e8481c1b4268f26751048e1e8c897b675/app/controllers/api/v1/accounts/conversations/messages_controller.rb) показывает создание и повторную постановку неудачного сообщения в очередь.

## Лицензия и границы
[Корень](https://github.com/chatwoot/chatwoot/blob/c9204f1e8481c1b4268f26751048e1e8c897b675/LICENSE): MIT за исключением enterprise и сторонних компонентов. [enterprise/LICENSE](https://github.com/chatwoot/chatwoot/blob/c9204f1e8481c1b4268f26751048e1e8c897b675/enterprise/LICENSE) требует договор и действующую лицензию для production; расположенные там Captain и audit-log модули нельзя считать MIT. Перечень функций тарифов не проверен.

## Для Studio
Изучать связи inbox/conversation/contact и отдельное состояние отправки; не считать повтор автоматически безопасным после неизвестного результата. Отдельный адаптер имеет смысл после проверки API, scopes и реальных нужд поддержки. [Compose](https://github.com/chatwoot/chatwoot/blob/c9204f1e8481c1b4268f26751048e1e8c897b675/docker-compose.yaml) показывает Rails, Sidekiq, PostgreSQL, Redis и сопутствующие сервисы: инфраструктура, обновления, хранение персональных данных и оплата подключённых провайдеров — дополнительные расходы. Threads в проверенном списке каналов отсутствует; совместимость не установлена.

Проверены выбранные файлы, не весь проект; конфигурация, доступность API, тарифы, лимиты и фактическая работа не проверены. Код не переносится.
