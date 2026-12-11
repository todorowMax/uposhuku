# junhoyeo/threads-api

Проверен локальный commit `88d9e508702115cce902e6f92882d3da984f8158`. Лицензия: MIT ([текст](https://github.com/junhoyeo/threads-api/blob/88d9e508702115cce902e6f92882d3da984f8158/LICENSE)).

**Канал и доступ.** Архивный неофициальный Threads API, мобильные/private endpoints и логин; это библиотека, не MCP.

| Заявление | Факт в исходниках / граница проверки |
| --- | --- |
| Исторический README перечисляет публикацию и чтение | Код использует private запросы и аутентификацию; архив не подтверждает текущую совместимость. |

**Надёжность.** Исторические курсоры next_max_id/paging_tokens, разные методы для страниц; обработка ошибок и логин есть. Автоматический refresh и надёжная стратегия сетевых повторов не подтверждены.

**Для Studio.** Только исторический референс возможных сценариев и форм данных; не использовать как активный адаптер.

## Операции

Обнаруженные методы класса (включая внутренние): `syncLoginExperiments`, `encryptPassword`, `login`, `getUserIDfromUsernameWithInstagram`, `getUserIDfromUsername`, `getCurrentUserID`, `getUserProfile`, `getUserProfileLoggedIn`, `getUserProfileThreads`, `getUserProfileThreadsLoggedIn`, `getUserProfileReplies`, `getUserProfileRepliesLoggedIn`, `getUserFollowers`, `getUserFollowings`, `getPostIDfromThreadID`, `getPostIDfromURL`, `getThreads`, `getThreadsLoggedIn`, `getThreadLikers`, `getTimeline`, `like`, `unlike`, `follow`, `unfollow`, `repost`, `unrepost`, `mute`, `unmute`, `block`, `unblock`, `getNotifications`, `setNotificationsSeen`, `searchUsers`, `getRecommendedUsers`, `getToken`, `publish`, `delete`, `publishWithImage`, `uploadImage`.

Источники: [архивное описание](https://github.com/junhoyeo/threads-api/blob/88d9e508702115cce902e6f92882d3da984f8158/PRESERVED.md); [реализация](https://github.com/junhoyeo/threads-api/blob/88d9e508702115cce902e6f92882d3da984f8158/threads-api/src/threads-api.ts); [тесты](https://github.com/junhoyeo/threads-api/blob/88d9e508702115cce902e6f92882d3da984f8158/threads-api/__test__/getThreads.test.ts).
Статический анализ локальной копии; код и тесты не запускались, доступность сервиса и работа с аккаунтом не проверены.
