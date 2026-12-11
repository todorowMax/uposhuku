# Mautic — статический разбор

Срез 05.12.2026: [mautic/mautic](https://github.com/mautic/mautic/tree/75ff0d78da3ba8ff98a8c76c6efe01dd57807783), SHA `75ff0d78da3ba8ff98a8c76c6efe01dd57807783`. Исходники изучены локально; проект не запускался.

## Что найдено
[Campaign subscriber](https://github.com/mautic/mautic/blob/75ff0d78da3ba8ff98a8c76c6efe01dd57807783/app/bundles/EmailBundle/EventListener/CampaignSubscriber.php) регистрирует email-действия и решения по открытию, клику и ответу. [Команда](https://github.com/mautic/mautic/blob/75ff0d78da3ba8ff98a8c76c6efe01dd57807783/app/bundles/CampaignBundle/Command/TriggerCampaignCommand.php) запускает события опубликованных кампаний по расписанию. [DoNotContact](https://github.com/mautic/mautic/blob/75ff0d78da3ba8ff98a8c76c6efe01dd57807783/app/bundles/LeadBundle/Entity/DoNotContact.php) хранит причину и канал: отписка, bounce и ручной запрет различаются. В исходниках также есть [SMS](https://github.com/mautic/mautic/tree/75ff0d78da3ba8ff98a8c76c6efe01dd57807783/app/bundles/SmsBundle), webhook и плагины; наличие не гарантирует работающего провайдера или всех интеграций.

## Лицензия и затраты
[LICENSE](https://github.com/mautic/mautic/blob/75ff0d78da3ba8ff98a8c76c6efe01dd57807783/LICENSE.txt) — GPL-3.0-or-later; компоненты имеют отдельные уведомления. Не делаем выводов о юридической совместимости будущего продукта без анализа способа распространения и интеграции. Потребуются PHP-приложение, БД, планировщик, почтовый/SMS-провайдер, обслуживание и репутация отправителя; затраты отправки не равны стоимости лицензии. Условия сторонних hosted-сборок и платных плагинов не проверены.

## Для Studio
При появлении собственной базы подписчиков изучить адаптер к отдельному сервису: сегмент, разрешение на канал, версия сообщения, расписание, отписка и подтверждённый результат. Не запускать холодные рассылки из факта наличия контакта; события open/click — сигналы, а не доказательство создания заказа. Для первого сценария Threads полноценный lifecycle-движок пока не обязателен.

Проверены выбранные файлы, не весь проект; конфигурация, доступность API, тарифы, лимиты и фактическая работа не проверены. Код не переносится.
