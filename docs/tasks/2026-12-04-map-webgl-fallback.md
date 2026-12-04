# Заглушка карты без WebGL2

- Created: 2026-12-04
- Project / repo: uposhuku (Findlyfy)
- Final status: partly done (в development и на dev выложено; prod и origin только по go владельца)

## Goal

У ~10 посетителей prod на `/` нет WebGL2 (iPhone Safari iOS 18.7, встроенный браузер Facebook, десктопы без GPU-ускорения). Они видят ошибку «WebGL2 is required to display this map» как `render_error`. Нужна заглушка: статичный кадр вместо карты, понятный текст по-украински и рабочий интерфейс вокруг.

## Что уже есть (разведка)

- `components/maplibre/vibe-map.tsx` грузит `maplibre-scene` через `dynamic`; `new maplibregl.Map` в эффекте сцены бросает, если WebGL2 нет, ошибку ловит `app/error.tsx` и шлёт `render_error`.
- Статичный кадр: серверная заставка `MapSkeleton` (планета `/map/loading-planet.webp` и контур Украины, чистый CSS/SVG). Глобуса-компонента в `development` нет, в ветке на 2026-12-04 «глобус» это та же заставка.
- `ChromeReveal` показывает панели по `data-map-ready` или через 8 с.
- Клиентский `reportError` из `kit/` шлёт только `error|warn`, `kit/` менять нельзя (subtree), поэтому `info` пишем своим маршрутом через `logServer`.

## Flow brief (ui-flow)

- Кто и где: любой посетитель на `/` (и на `/p/[id]` в той же раскладке), без WebGL2 или при сбое инициализации карты.
- Что видит: заставка остаётся статичной (без «Мапа підвантажується…» и анимации), поверх карточка «Карта потребує WebGL2» и три совета; панели (поле запроса, вход, кнопки внизу) появляются сразу, без ожидания 8 с.
- Что может сделать: кнопка «Спробувати ще раз» (перезагрузка), пользоваться запросом, профилями, лентой и входом как раньше.
- Ошибки и пустое: карточка не закрывается, потому что без карты нечего закрывать; текст в `role="status"`.
- Клавиатура: кнопка в обычном порядке Tab, фокус виден (стили `Button`).

## Done criteria

- [ ] WebGL2 проверяется до создания MapLibre; без него карта не инициализируется и грузится без чанка сцены.
- [ ] Ошибка инициализации карты в рантайме даёт тот же fallback и не доходит до `render_error`.
- [ ] Один безличный `info` `map_unsupported` в журнале (без UA-деталей в теле, без id), не чаще раза за загрузку.
- [ ] Интерфейс вокруг работает, панели видны сразу.
- [ ] `npm run budget` зелёный, `/` не вырос заметно.
- [ ] Тесты падают без правки; `lint`, `typecheck`, `test` зелёные.
- [ ] Проверено на 375 px и desktop по DOM с подменой `getContext`.
- [ ] Выложено на dev. Prod и push только по go владельца.

## Items

| # | Item | Status | Evidence |
| --- | --- | --- | --- |
| 1 | Разведка | done | см. выше |
| 2 | `lib/maplibre/webgl-support.ts`: `hasWebGL2()` | done | `tests/hooks/map-unsupported.test.tsx` (hasWebGL2) |
| 3 | `lib/map/map-unsupported.ts`: флаг на `<html>`, подписка, одно `info` через `POST /api/map/unsupported` + маршрут (rate limit) | done | `tests/unit/map-unsupported-route.test.ts` |
| 4 | `VibeMap`: проверка до `dynamic`, подписка на сбой; try/catch вокруг `new Map` в сцене | done | тест VibeMap: без WebGL2 сцена не монтируется, сбой в рантайме даёт заглушку |
| 5 | `MapUnsupportedNotice` + CSS, `ChromeReveal` реагирует на флаг, скелетон статичен | done | DOM на 375 и 1280: заглушка, панели, нет горизонтального скролла, фокус-кольцо добавлено |
| 6 | Тесты (jsdom, мок `getContext`; маршрут) | done | 7 новых тестов; при `return true` вместо `false` в `hasWebGL2` 2 теста падают |
| 7 | lint, typecheck, test, budget | done | lint 0 errors, typecheck чисто, test 222 файла/2015 зелёные, budget `/` 1 652 791 из 1 670 000 (+2,4 КБ) |
| 8 | Проверка 375 px/desktop, клавиатура | done | iframe с подменой `getContext('webgl2')`: заглушка видна, canvas нет, панели видны; заметка: клавиатуру проверял по computed outline |
| 9 | Деплой на dev | done | версия 00c61d9f; `POST /api/map/unsupported` на dev даёт запись `info` `map_unsupported` `{reason: no-webgl2}` в `logs` (wrangler d1); на dev `/` с подменой `getContext` показывает заглушку |
| 10 | Влить в `development` (rebase на 38904ff, lint/typecheck/test 223/2016, budget) | done | коммит 3b1df19 |

## Decisions

- `info` через собственный маршрут `/api/map/unsupported`, а не `reportError`: kit-клиент не умеет `info`, `kit/` не трогаем. (why: subtree)
- Статичный кадр = существующий `MapSkeleton`, нового ассета нет. (why: бюджет first-load и единый вид)

## Lessons (candidates)

- - Отсутствие проверки `info` на реальном iPhone: подмена `getContext` не равна настоящему Safari.

## Not verified

- Реальный iPhone Safari и встроенный браузер Facebook; реальное нажатие Tab (кольцо фокуса проверено только по CSS-правилу).
