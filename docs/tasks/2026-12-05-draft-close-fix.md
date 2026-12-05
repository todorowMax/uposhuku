# Пустой подготовленный запрос снова раскрывается

- Created: 2026-12-05
- Project / repo: uposhuku
- Final status: done (код и PR; production не выпущен)

## Goal

После удаления текста подготовленного запроса клик вне формы должен завершать сворачивание без повторного открытия и пересечения кнопок с фильтрами. Крестик карточки специалиста должен выполнять закрытие до изменения геометрии формы. Существующую форму, данные и дизайн сохраняем.

## Done criteria

- [x] Причина подтверждена кодом и воспроизведением до fix.
- [x] Пустая форма остаётся закрытой после окончания обеих фаз анимации и после повторного ручного открытия/закрытия.
- [x] Непустой текст/файлы защищены от закрытия как раньше; условия без текста не теряются; новые incoming/error notices доступны.
- [x] Закрытие открытой карточки специалиста крестиком работает после очистки imported формы; отдельный audit map-card handlers.
- [x] Regression fail before / pass after; targeted tests/lint/typecheck; browser desktop/375, keyboard focus.
- [x] PR готов, production не меняется без отдельного разрешения на этот follow-up batch.

## Items

| # | Item / files / check / risk | Status | Evidence |
| --- | --- | --- | --- |
| 1 | Диагностика notice/phase/state/storage; риск замаскировать анимацию CSS | done | Причина подтверждена source и старой сборкой3037; independent review добавил2race cases. |
| 2 | Минимальная lifecycle правка + regression; composer/hook/tests; риск потери условий/pending | done | Terra6.1 High + Sol independent review + root review;29targeted hooks,2новые regression fail-before/pass-after. |
| 3 | Checks + real local browser desktop375; no publish; риск проверить старый bundle | done | Source Next3038: desktop1800×987,375×812,touch,keyboard/focus;235files/2099tests,lint,typecheck,build,budget PASS. |
| 5 | Закрытие map-card/profile: maplibre-scene handlers + outside pointerdown; риск скрыть независимый баг | done | Read-only map audit; synthetic desktop X normal/hold≥175ms PASS, position stable until release. Mobile X остаётся gap. |
| 4 | PR + итог и ограничение выпуска | done | PR6 кproduction; source commits11fc48d/fc222fc, всеrequiredchecks иbrowserPASS; безmerge/deploy. |

## Decisions

- Новый follow-up branch codex/draft-close-fix основан на production d203a939. Main dirty clone не трогаем.
- Причина в конфликте imperative open notice и close lifecycle, не новая дизайн-задача; tokens/animation timings/layout не менять.
- Нельзя удалять непустые параметры/файлы, pending публикацию или provenance ради скрытия notice. Если пустая notice остаётся внутри закрытой формы, она не должна принудительно открывать её. Автопоказ нового notice должен срабатывать по появлению нового события, не на каждый переход closed.
- Не менять auth/phone/payment/consent, API, бюджет bundle или production settings.

## Executor brief

Terra6.1 High; до15мин/20calls; командыtimeout120s, тесты180s. Read AGENTS.md, DESIGN.md, profile components/react-logic/testing, docs/features/requests.md. May edit components/composer/request-composer.tsx, use-draft-link-import.ts only if needed, tests/hooks/draft-link-composer.test.tsx and focused new tests. No broadrefactor/CSS/redesign. Regression must import, erase, outside pointerdown, advance full close timers/microtasks and assert closed remains; repeat reopen/close and test preserved params + pending safety. Prove fails with original implementation via temporary isolated file replacement ONLY your own patch restored finally (no gitreset). Preserve all previous16hook cases. No gitcommit/push/merge/deploy, no real posts. Stop/report missing costly input or same failure twice. Root reviews diff and browser.

## Lessons (candidates)

- Previous pilot checked import/reload/conflict, but missed erase→outside close with persistent imported notice. Add lifecycle regression, not animation timeout workaround.

- Root воспроизвёл старый OpenNext3037: restore imported → удалить текст → clickMap → после фаз data-phase=open,textempty. Terra подтвердил failing regression на исходномd203a93.

- Уточнение для крестика профиля: закрывать пустую форму по завершённому click, а не pointerdown. Иначе ResizeObserver карты может сдвинуть карточку между нажатием и отпусканием. Сначала выполняется onClick карточки, затем outside dismissal; portal исключения остаются. Добавляется regression на порядок событий.
- Для реального UI готовится одна явно синтетическая managed-profile fixture только в изолированной локальной D1, без платежей/запросов/сессий и без удаления строк. Production не изменяется.

## Передача в новую сессию — 2026-12-05

Этот раздел уточняет промежуточные статусы таблицы выше. Сессию меняем по просьбе владельца до продолжения работы. Не начинать реализацию заново.

### Рабочая копия и границы

- Работать в `/private/tmp/uposhuku-request-draft-links`, ветка `codex/draft-close-fix`, HEAD `d203a939bf164bd54d30b0acc887e29efc4317b5`. Проверено при передаче.
- Основной clone `/Users/maxtodorov/Files/GitHub/uposhuku` содержит чужие изменения; не переключать, не stash/reset и не переносить их.
- Незакоммиченные файлы нашего fix: `components/composer/request-composer.tsx`, `tests/hooks/draft-link-composer.test.tsx`, этот документ и `docs/tasks/README.md`.
- Ещё изменён `next-env.d.ts`: Next dev автоматически поменял пути dev types. Не включать этот generated diff в commit; сначала проверить содержимое и восстановить только эти известные изменения генератора, не чужую работу.
- Главный агент планирует и ревьювит; реализацию делегировать Terra 6.1 High, Sol можно использовать для проверок. Не менять дизайн, CSS, длительности анимаций, auth/phone/payment, не внедрять AI. UI украинский, общение и task docs русские.
- Этот follow-up НЕ разрешён к production: прежнее разрешение относилось к PR4. После готового reviewable PR запросить отдельный go согласно GIT-4. Реальные Threads-комментарии и публикации запросов запрещены без разрешения.

### Что доказано и изменено

1. **Повторное открытие: причина подтверждена.** Старый эффект реагировал на `inputPhase=closed`, пока imported notice оставался true. Старый OpenNext на 3037 воспроизвёл: импорт → удалить весь текст → клик по карте → после обеих фаз снова `data-phase=open`, текст пустой.
2. Terra заменил этот эффект отслеживанием новых notice-событий через `previousNotice`. Старый notice больше не раскрывает закрытую форму. Новый loading/error, в том числе во время обеих фаз закрытия, отменяет таймер и открывает форму. Сохранение параметров, pending и файлов покрыто тестами.
3. **Крестик карточки: подтверждён порядок событий, браузерный fix ещё не доказан.** Outside handler срабатывал на pointerdown, до onClick кнопки. ResizeObserver в `components/maplibre/maplibre-scene.tsx` пересчитывает позицию карточки по `[data-top-stack]` и может сдвинуть её между нажатием и отпусканием. Новый handler слушает завершённый document click, сохраняя исключения формы и порталов. Внешний onClick успевает выполниться до сворачивания.
4. Быстрый клик X по Kyrylo на production один раз успешно закрыл карточку; это НЕ доказательство устранения reported intermittent бага. Последующие клики K попадали, вероятно, в кластер карты; не путать кластер с карточкой. Код карты/профиля не меняли.

### Проверки и их границы

- Отчёт Terra: **27/27 targeted hooks** в `tests/hooks/draft-link-composer.test.tsx` проходят; typecheck и `lint:ci` проходят, 4 прежних stylelint warnings.
- Регрессии действительно падали до правки: повторное открытие; внешний pointerdown уже переводил форму в closing до click. После правки проверены внешний onClick с phase=open, keyboard click, внутренние клики формы/портала, новые notices во время закрытия, сохранность данных.
- Главный агент прочитал итоговый composer diff, но окончательное независимое ревью и browser verification не завершены. Не выдавать отчёт subagent за личную browser-проверку.
- Полные `npm run lint`, `npm run typecheck`, `npm test` и сборку для итогового diff ещё нужно завершить по правилам репозитория; не повторять без причины уже выполненные целевые тесты.
- Node24: `/Users/maxtodorov/.nvm/versions/node/v24.8.0/bin` добавить в PATH.

### Локальное окружение для продолжения

- **3037 — старый собранный OpenNext**, пригоден для before-reproduction, НЕ показывает правки source. Не заявлять, что fix проверен на нём без rebuild.
- **3038 — новый Next dev**, Sol запустил PID25586, session91526, ограничение 1800s; мог завершиться к новой сессии. Лог `.cache/local-close-next-3038.log`. При необходимости запустить заново штатным repo script с PORT=3038. Не запускать конфликтующие build/dev в одной `.next`.
- Изолированная локальная D1: один явно синтетический исполнитель `me-local-close-fixture`, имя `Тест закриття картки`, managed tier3, Киев 50.4501/30.5234, tags ровно `[ui-ux-design]`, без фото/работ. Fixture SQL `.cache/local-close-fixture.sql`, INSERT ON CONFLICT DO NOTHING. Никаких production данных/изменений.
- Sol проверил GET `/api/map/performers` на3038: 200, ровно этот один исполнитель, без лишних записей. Counts users1/profiles1/managed1/requests0/payments0/sessions0/draftlinks2. Не запускать broad db seed и ничего не удалять.
- Local draft URL: `http://localhost:3038/draft-request#gP5l-kWanL9zP2zYqkObTR8MNipqrT0E`. Второй synthetic budget25000/Kyiv: `http://localhost:3038/draft-request#ojdaCTJzjbcIRwqUf-zAD_B0OclzZpsH`. Это локальные тестовые ссылки, не реальные токены аккаунта. При expired link использовать существующий local flow, не создавать production записи.
- Chrome id3. Старая local tab1776638961 на3037; production tab1776638948. Handles прежней REPL не считать доступными. Использовать документированный CUA; первым вызовом получить документацию. Не обходить CUA через shell/Playwright injection.

### Последовательность следующей сессии

1. Прочитать AGENTS.md, DESIGN.md, README, relevant feature/rules и этот документ; проверить branch/status/HEAD и upstream. Сохранить незакоммиченный fix.
2. Независимо review composer и тесты. Особое внимание новым notice во время closing, отмене timer, сохранности параметров/files/pending и порядку click.
3. На **3038** проверить desktop и375px: открыть draft, очистить, outside click, дождаться обеих фаз (300+380ms), остаётся closed; вручную открыть/закрыть повторно; никаких перекрытий фильтров. Проверить keyboard/visible focus. Ничего не публиковать.
4. На синтетической карточке проверить X обычным и удержанным кликом (~150–300ms), пока пустой composer открыт; карточка закрывается, composer не перехватывает клик. При необходимости сравнить с3037, где та же local D1. Не менять map-код без нового доказательства.
5. Завершить обязательные checks и review, обновить статусы/доказательства документа, commit только перечисленных source/test/docs файлов (украинское сообщение), push SSH и scoped PR. Не stage `.cache`, generated файл и чужие изменения.
6. Разобраться с актуальным base: предыдущая feature уже в production, development sync PR5 был открыт. Проверить его текущий статус до выбора базы; не смешать старую feature с новым fix и не мерджить CLI. Затем подготовить concrete PR и запросить отдельное разрешение на production.

### Состояние предыдущего выпуска (исторический снимок, перепроверить remote)

- PR4 `https://github.com/todorowMax/uposhuku/pull/4` merged в production, merge d203a939, workflow47546720908 SUCCESS. Worker version78dcb6c7-9557-44ae-b5b3-be7bfa3b4e8d; migration0048 применена. Это предыдущий выпуск, не текущий bugfix.
- PR5 `https://github.com/todorowMax/uposhuku/pull/5` синхронизирует ту же feature в development; последний снимок OPEN, все checks green (run47547156166). Head46062becfbb6d305032e677da62e40c827fb06c4, development был9adc6e7. Ни один новый merge в этой передаче не выполнен.
- GitHub connector mutation возвращал403; `gh` доступен для read/create/edit PR, merge только UI/API. SSH remote `git@github.com:todorowMax/uposhuku.git`.
- Публичная тестируемая ссылка уже создана: `https://findlyfy.com/draft-request#QAiREdnK2myNjJUgrEtRGl8kLNFbGy9S`. Не создавать повторно. В Marketing Studio комментарий и ссылка сохранены, карточка deferred, outbound actions пусты; публикация ожидает владельца и подтверждения Украины. Для текущего bugfix Studio не трогать.

## Not verified

- Исправления в реальном браузере после изменения: desktop,375px, keyboard, стабильное закрытие карточки.
- Полный набор итоговых checks/build и окончательное независимое ревью.
- Новый commit/PR и production fix отсутствуют; разрешения на выпуск этого batch нет.

## Final status

in progress — реализация и целевые проверки готовы по отчёту исполнителя; передано в новую сессию для review, browser QA и подготовки PR. Работа здесь остановлена после сохранения передачи.

## Продолжение 2026-12-05: независимая приёмка

- Root подтвердил branch/HEAD и состав diff; fetch production/development, PR5 всё ещё OPEN. Готовим отдельный PR к production (только ревью, без merge/deploy), чтобы не смешать feature sync из PR5.
- Executor QA: GPT-6.2 Sol High, fork none. Работать только в этом worktree. До 20 минут / 45 вызовов. Read-only code/browser; запись отчёта только `.cache/draft-close-qa.md`. Команды hard timeout 180s (build 300s), UI вызовы до30s. Node24 PATH как выше.
- Сначала реальные проверки через CUA на3038: desktop,375px, Tab с видимым focus, import/erase/outside/wait/reopen; X обычный/удержанный150–300ms на единственном synthetic исполнителе. Проверять source bundle, data-phase и сохранность условий; не публиковать, не создавать production записи, main clone не трогать. API/tests дополняют, но не заменяют реальный UI.
- После браузера остановить только наш dev3038 при необходимости build, выполнить npm run lint, npm run typecheck, npm test, npm run build, npm run budget. Не менять source и не коммитить. Не повторять целевые27 отдельно без причины. Если проверка не проходит, сообщить root точный output и продолжать независимые проверки; не исправлять код.
- Документация CUA: первый вызов cua.getState(), затем только документированные методы; read DOM/text первым, screenshot для focus/visual mismatch. Закрывать browser activity перед другими инструментами/финалом. Никаких обходов CUA через shell/Playwright injection.
- Проверка считается done только с конкретным результатом каждого сценария и проверок; сообщать unexpected extra values. Отчёт после browser и после checks; при одинаковом сбое дважды остановить зависимую ветку.

### Findings независимого ревью и brief доработки

2026-12-05, Sol read-only, root подтвердил source paths:

1. P2: loading пустого первого draft → outside click запускает phaseTimer → incoming/applyDraft раскрывает заполненную форму, но не отменяет timer. Новый notice effect проверяет phase=closed/closing, видит уже open и пропускает cancellation; через680ms заполненная форма закрывается. Нужен единый clearPhaseTimer перед applyDraft, включая recoverable pending restore.
2. P2: после закрытой error новая некорректная hash-ссылка на том же route создаёт новый объект error с тем же kind. Tracking только kind пропускает событие; сравнивать идентичность link-event, не повторно раскрывать тот же snapshot.

Исполнитель доработки: Terra6.1 High. До12мин/22calls. May change composer/request-composer.tsx, use-draft-link-import.ts, tests/hooks/draft-link-composer.test.tsx. Read AGENTS/DESIGN/relevant profile components/react-logic/testing и этот doc. Внедрить минимальную cancellation в общем applyDraft, событийное сравнение snapshot (store stable until set), без timings/CSS/map/API/auth изменений. Сохранить27tests и добавить2meaningful regressions: loading→outside→incoming до окончания close→после680ms open+text; error→close→new error same kind→open (same old event across close stays closed). Для новых тестов доказать fail на доработанном исходном patch перед новым fix (только backup/restore своих изменений; никакого reset). Run targeted/typecheck/lint:ci (hard timeout180s), сообщить root для full checks. Не build пока browser dev3038 работает; не CUA/commit/push/публикаций. Отчёт .cache/draft-close-refinement.md. Root ревьювит diff. При одинаковом сбое дважды сообщить и остановить зависимую ветку.

Lessons исполнителя: ранняя версия исправления не отменяла timer в существующем imperative applyDraft пути и принимала event kind за event identity. Добавлены review cases; тип события сам по себе не доказывает, что событие старое.

## Итоговая приёмка текущей сессии, 2026-12-05

- Root проверил source/test diff первого commit11fc48d: composer, use-draft-link-import и regression tests. Последующая mobile geometry доработка описана ниже; CSS/API/auth/payments не менялись.
- Sol CUA: source3038 на desktop1800×987 и375×812, closed после обеих фаз и после повторного открытия; keyboard Tab/Enter, синий visible focus, условия budget25000/Kyiv сохранены. Три фильтра проверены hit-test, лишних групп нет. Непустой текст не сворачивается.
- Desktop synthetic specialist X обычный и удержанный≥175ms: до release phase=open, центр X не двигается; после release карточки нет, форма closing→closed. На окончательной версии после двух внутренних race доработок повторён mobile composer smoke.
- Terra regression proof:2новых теста падали до refinement;29/29targeted hooks прошли. Полный стандартный npm test без параллельной нагрузки:235/235files,2099/2099tests,152.60s. Первый совместный прогон был прерван180s и давал timeout в feed-city-paging; повтор без нагрузки полностью зелёный, baseline изменений не потребовалось.
- Полный npm run lint PASS:385 ESLint/4Stylelint warnings, прежние ceilings. Typecheck PASS; lint:ci PASS. Next production build и budget PASS; /draft-request1 669 608/1 670 000bytes (392bytes запаса). Budget не повышали.
- Dev3038 остановлен перед build. Build вернул next-env.d.ts к tracked содержимому; generated diff в commit не входит.

### Ограничения приёмки после финальной доработки

- Медленная настоящая сеть/OAuth и новые notice events проверены regression hooks, без реальной публикации/входа.
- Production текущего fix не выпускался, отдельного go нет. Реальных запросов/комментариев не отправляли.
- CI для pull_request в production не запускается текущим workflow (только development/main); workflow вне scope. Локальные проверки приведены выше.

## Остаточное перекрытие mobile X: подтверждено и расширение scope

После commit11fc48d Sol довёл проверку до стабильного open на375×812 и доказал остаточную часть бага2. Form [16,24,343,288], topStack [0,0,375,360], card [12,316.5,351,415.5], X [312,337.5,30,30]. ЦентрX(327,353) отдаёт filter-action «Фільтри» через elementFromPoint,6/9 точек перекрыты. Это actual FAIL, а не только unverified. Desktop normal/hold fix работает.

Причина source: mobile branch maplibre-scene place() полностью снимает max-height и не учитывает верхний stack; CSS .map-card-person считает max-height от постоянных13rem, хотя раскрытый imported composer+фильтры выше. Desktop уже измеряет stack через topEdgeUnderStack и ResizeObserver. Новый scope разрешает минимальную адаптацию mobile geometry этого же пути: обеспечить верх карточки ниже фактического composer/filter stack, сохранить нижнее крепление/CTA/внутреннюю прокрутку тела. Не менять размеры/позицию формы, z-index, анимационные timings или всю карту.

Executor Terra6.1 High: до12мин/22calls. May edit components/maplibre/maplibre-scene.tsx, lib/maplibre/stack-edges.ts (если reusable geometry helper нужен), app/styles/map-controls.css только если требуется bound variable вместо константы, focused tests. Читать DESIGN, profile styles/react-logic/components/testing и feature map; ограничения остальных features сохраняются. Сначала точное минимальное решение root; затем meaningful regression fail-before/pass-after (геометрия с actual bounds, не snapshot стилей), lint/typecheck/targeted (hard timeout180s). Не повторять full suite/build до финального source и окончания dev browser3038; root/Sol повторят необходимые finalchecks. Никаких реальных публикаций/auth/payment/production изменений, no commit/push. Root ревьювит source, Sol CUA finaldesktop375/X. Не поднимать слой карточки поверх формы как обход.

Проверки перед mobile-доработкой: lint/typecheck2099tests/build/budget PASS; deadcode дважды180s timeout безdiagnostic, не PASS. Commit11fc48d сохранён локально, push/PR ещё не выполнены.

### Финальный browser после mobile geometry

Sol CUA на375×812: card[12,372,351,360], X[312,393,30,30], центр(327,408) попадает вX; все9/9точек доступны (доfix3/9, центр попадал в«Фільтри»). Настоящий touch tap X убрал карточку сразу, composer closing→closed. Desktop1800×987 ordinary X иheld240ms PASS, при удержании phase=open и Xне движется, release убираетcard. Import117chars/25k/Kyiv,erase/outside/reopen,visiblekeyboardfocus,hit-test всех3filtersPASS. Resizeсохранилусловия.

Geometry реализована в существующем mobile place() через reusable placeMobileCard и measured topEdgeUnderStack;bottom anchor не меняется. Regression2cases fail-before/pass-after; typecheck/lint:ciPASS. Финальный fullsuite/build/budget выполняются после этойправки. Постоянное поведение перенесено в docs/features/requests.md и DESIGN.md.

Предыдущий mobile X gap выше теперь закрыт реальным touch тестом; это исторические записи до доработки. Production/публикаций нет.

## Окончательные проверки, 2026-12-05

После mobile geometry повторно PASS: npm run lint (0errors,385ESLint/4Stylelintwarnings), npm run typecheck, стандартный npm test (236/236files,2101/2101tests,152.17s), npm run build, npm run budget (все8routes; /draft-request1 669 608/1 670 000bytes). Геометрическая regression падала доfix и проходит после. Independent review замечания закрыты, root diffreviewPASS.

Deadcode не подтверждён: два180s timeout безdiagnostic; это неPASS. CSS иtimings не менялись. Локальный dev3038 остановлен, next-env.d.ts безdiff. Изменения Studio сохранены отдельно вrepo marketing-studio,commit2bccd25,bundle190148,900/1180native review.

Следующий шаг здесь: commit mobile bounds иfeature/docs, push толькоcodex/draft-close-fix поSSH, scoped PR кproduction. Неmerge/deploy. ProductionHEAD поghAPI всёещёd203a939. Maincloneнетронут.

## Final status и передача — 2026-12-05

Done: [PR6](https://github.com/todorowMax/uposhuku/pull/6) открыт кproduction с двумя source commits11fc48d иfc222fc. Оба исходных бага закрыты в source иреальномChrome desktop/375touch. Независимые замечания ревью устранены;2101tests/lint/typecheck/build/budgetPASS. Knip остаётся неподтверждённым после2timeouts180s.

Важное для следующей сессии:

- Worktree `/private/tmp/uposhuku-request-draft-links`, branch `codex/draft-close-fix`. Сначала gitstatus/HEAD и этотдокумент; source ужеpush вPR6. Mainclone `/Users/maxtodorov/Files/GitHub/uposhuku` не трогать. Dev3038 остановлен,3037старыйpreviewне проверяетfix.
- Для git hooks тоже нужен PATH сNode24 (`/Users/maxtodorov/.nvm/versions/node/v24.8.0/bin`). Первая push попытка сNode22 остановилась: experimentalwarning испортил JSONStylelint. Повтор сNode24 прошёл typecheck иratchet385/4 безbypass, пакетwarninglimitsне изменён.
- Production этогоbatch НЕ выпускался. Отдельное разрешение владельца наmerge/release нужно поGIT-4; прежнийgoPR4не действует. Реальные Threads комментарии/запросы не отправлялись, встроенныйAIне реализован. PR5developmentsync не меняли.
- MarketingStudio отдельно: `/Users/maxtodorov/Files/GitHub/marketing-studio`, branchcodex/card-center, commit2bccd25. Новаяapp`dist/Marketing Studio-20261205-190148.app`, task`docs/tasks/2026-12-05-inline-card-workspace.md`. Remoteотсутствует; это локальныйсрез, ownerappданныевQAне трогали. Native900/1180review пройден; полнаяnativeTab/scrollприёмка ограниченаCUAошибками, см.тотдокумент.
- Не требуется повторятьуспешныеchecks безновыхcodechanges. Перед выпуском перепроверить актуальнуюproductionbase,PRhead/mergeability ивыбранныйbatch.

Lessons: передgitоперациями использовать тотжеNode24,на котором проверенпроект. ПроверкуX доводитьдореальногоhit-test иtapнаstableopen,не останавливатьсянаобнаруженномперекрытии какunverified.
