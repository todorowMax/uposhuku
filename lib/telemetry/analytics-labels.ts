// lib/telemetry/analytics-labels.ts
//
// Підписи подій для звіту «Аналітика»: людською мовою замість snake_case.
// Подій поза списком показуємо за назвою.

export const EVENT_LABELS: Record<string, string> = {
  page_view: "Перегляд сторінки",
  map_ready: "Карта відкрилась",
  composer_focused: "Почали писати запит",
  composer_tags_detected: "Розпізнано теги запиту",
  request_submit_clicked: "Натиснули «Опублікувати»",
  auth_started: "Почали вхід",
  auth_code_sent: "Код входу надіслано",
  auth_completed: "Увійшли або зареєструвались",
  auth_failed: "Вхід не вдався",
  request_published: "Запит опубліковано",
  offer_received: "Отримано пропозицію",
  offers_panel_opened: "Відкрили пропозиції",
  chat_opened: "Відкрили чат",
  message_sent: "Надіслано повідомлення",
  deal_created: "Створено угоду",
  deal_accepted: "Угоду прийнято",
  deal_paid: "Угоду оплачено",
  deal_completed: "Угоду завершено",
  review_left: "Залишили відгук",
  performer_cta_clicked: "Натиснули «Я виконавець»",
  performer_profile_opened: "Відкрили профіль виконавця",
  marker_clicked: "Клік по мітці на карті",
  group_clicked: "Клік по групі міток",
  profile_editor_opened: "Відкрили редактор профілю",
  profile_saved: "Профіль збережено",
  profile_published: "Профіль опубліковано",
  placement_opened: "Відкрили розміщення",
  placement_tier_selected: "Обрали тариф розміщення",
  placement_paid: "Розміщення оплачено",
  feed_opened: "Відкрили стрічку запитів",
  response_sent: "Відповіли на запит",
  consent_chosen: "Обрали згоду на статистику",
};

export const eventLabel = (name: string): string => EVENT_LABELS[name] ?? name;
