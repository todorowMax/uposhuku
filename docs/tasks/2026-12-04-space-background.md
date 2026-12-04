# Фон 404 и главной: гладкий горизонт и звёздное небо

- Создано: 2026-12-04
- Проект: uposhuku
- Итог: partly done

## Цель

Убрать «лесенку» на краю планеты, дать красивое звёздное небо без тяжёлого растра, не утяжелив страницы.

## Критерии готовности

- [x] Край планеты на 404 гладкий (векторная маска, не пиксели снимка).
- [x] Небо: FLUX 3 (вариант C, затемнён: чёрная точка 0,05, гамма 1,55, ×1,12), AVIF/WebP: `sky` 1600 px 115 КБ, `sky-large` 2736 px 331 КБ (≥70rem). Процедурный SVG отвергнут владельцем как «дешёвый». Атмосфера остаётся векторной.
- [x] Один общий слой неба: `.space-surface` в `app/styles/space-backdrop.css` (404 и главная).
- [x] Главная: у живого глобуса включено сглаживание (`antialias`).
- [ ] Планета на 404 в большем разрешении (сейчас снимок 1400×930).

## Пункты

| # | Пункт | Статус | Evidence |
| --- | --- | --- | --- |
| 1 | Найти фон: `app/not-found.module.css`, `app/styles/space-backdrop.css`, `public/map/not-found-globe.webp` (alpha-край без сглаживания) | done | причина: край снимка ступенчатый |
| 2 | Небо: FLUX 3 вариант C вместо `starfield-findlyfy.webp`; промпт: «pure star field photographed from orbit, razor-sharp small stars, faint teal and indigo Milky Way glow along the lower edge, dark toward the top, 16:9, no planets or text»; 3 варианта × $0,10 | done | `public/map/sky*.avif/webp` |
| 3 | Горизонт: `horizon-mask.svg` (маска круга) + `horizon-glow.svg` (кольцо и сияние) | done | скриншоты 800 px и 375 px |
| 4 | Главная: `canvasContextAttributes: { antialias: true }` в `maplibre-scene.tsx` | done | не проверено глазами на главной |
| 5 | Проверки | done | lint 0 ошибок, typecheck, `npm test` 2016/2016 (один прогон дал 2 красных, повтор зелёный), `npm run budget` ок |
| 6 | Планета в 2× разрешении | todo | нужен новый снимок MapLibre (скрипта в репо нет) или BFL |

## Решения

- Край задаёт маска-круг, свечение отдельным слоем: `filter` применяется до `mask`, поэтому drop-shadow не годится.
- Коробка глобуса держит пропорции 1400/930, чтобы маска и сияние совпадали на любой ширине.

## Not verified

- Главная после включения antialias (вид и нагрузка на слабых GPU).
- Небо на dev не выкладывал, главную с ним не смотрел.
- Планета остаётся 1400 px: на retina мягковата.
- Dev-деплой не делал, prod не трогал.
