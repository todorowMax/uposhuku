# Матрица адаптеров издателей

Снимок исходников: Postiz `b4b7d80fe2d9bcb72fc6465af070c084d038ec96`, Mixpost `df57648b866310446703f5294350552b62735df5`. Это инвентарь файлов и объявлений, а не проверка работы, разрешений API или полного набора форматов. Локальные корни: `/Users/maxtodorov/Files/research/marketing-studio/repos/gitroomhq--postiz-app` и `/Users/maxtodorov/Files/research/marketing-studio/repos/inovector--mixpost`.

Метод: все `*.provider.ts` в `libraries/nestjs-libraries/src/integrations/social`, имена `export class`, регистрация по активным `new …Provider()` в `socialIntegrationList`; смешивать их с auth, newsletter и payment provider нельзя. Столбцы P/A/PA/E — прямое текстовое объявление метода `post`/`analytics`/`postAnalytics`/`automationEvents` в файле; `—` не доказывает отсутствия реализации: она может наследоваться, называться иначе или быть временной заглушкой. `P` само по себе не подтверждает публикацию: например Kick/Twitch могут реализовывать иные действия, а TikTok upload требует действий пользователя. Inbox/listening из этих признаков не следует.

## Postiz

Найдено **36 файлов**, из них **35 зарегистрированных классов**, один отключённый. Реестр: [integration.manager.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/integration.manager.ts). `HIDDEN_PROVIDERS` может скрывать канал в UI.

| identifier | class | файл | В реестре | P | A | PA | E |
|---|---|---|---|---|---|---|---|
| bluesky | `BlueskyProvider` | [bluesky.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/bluesky.provider.ts) | да | + | — | + | — |
| devto | `DevToProvider` | [dev.to.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/dev.to.provider.ts) | да | + | — | + | — |
| discord | `DiscordProvider` | [discord.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/discord.provider.ts) | да | + | — | — | — |
| dribbble | `DribbbleProvider` | [dribbble.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/dribbble.provider.ts) | да | + | + | + | — |
| facebook | `FacebookProvider` | [facebook.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/facebook.provider.ts) | да | + | + | + | + |
| wrapcast | `FarcasterProvider` | [farcaster.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/farcaster.provider.ts) | да | + | — | + | — |
| gmb | `GmbProvider` | [gmb.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/gmb.provider.ts) | да | + | + | + | — |
| hashnode | `HashnodeProvider` | [hashnode.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/hashnode.provider.ts) | да | + | — | + | — |
| instagram | `InstagramProvider` | [instagram.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/instagram.provider.ts) | да | + | + | + | + |
| instagram-standalone | `InstagramStandaloneProvider` | [instagram.standalone.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/instagram.standalone.provider.ts) | да | + | + | + | + |
| kick | `KickProvider` | [kick.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/kick.provider.ts) | да | + | — | — | — |
| lemmy | `LemmyProvider` | [lemmy.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/lemmy.provider.ts) | да | + | — | + | — |
| linkedin-page | `LinkedinPageProvider` | [linkedin.page.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/linkedin.page.provider.ts) | да | — | + | + | — |
| linkedin | `LinkedinProvider` | [linkedin.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/linkedin.provider.ts) | да | + | — | — | — |
| listmonk | `ListmonkProvider` | [listmonk.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/listmonk.provider.ts) | да | + | — | + | — |
| mastodon-custom | `MastodonCustomProvider` | [mastodon.custom.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/mastodon.custom.provider.ts) | нет | — | — | — | — |
| mastodon | `MastodonProvider` | [mastodon.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/mastodon.provider.ts) | да | + | — | + | — |
| medium | `MediumProvider` | [medium.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/medium.provider.ts) | да | + | — | — | — |
| mewe | `MeweProvider` | [mewe.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/mewe.provider.ts) | да | + | — | — | — |
| moltbook | `MoltbookProvider` | [moltbook.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/moltbook.provider.ts) | да | + | — | — | — |
| nostr | `NostrProvider` | [nostr.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/nostr.provider.ts) | да | + | — | — | — |
| pinterest | `PinterestProvider` | [pinterest.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/pinterest.provider.ts) | да | + | + | + | — |
| reddit | `RedditProvider` | [reddit.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/reddit.provider.ts) | да | + | — | + | — |
| skool | `SkoolProvider` | [skool.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/skool.provider.ts) | да | + | — | — | — |
| slack | `SlackProvider` | [slack.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/slack.provider.ts) | да | + | — | — | — |
| telegram | `TelegramProvider` | [telegram.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/telegram.provider.ts) | да | + | — | — | — |
| threads | `ThreadsProvider` | [threads.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/threads.provider.ts) | да | + | + | + | — |
| tiktok-business | `TiktokBusinessProvider` | [tiktok.business.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/tiktok.business.provider.ts) | да | + | + | + | — |
| tiktok | `TiktokProvider` | [tiktok.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/tiktok.provider.ts) | да | + | + | + | — |
| tumblr | `TumblrProvider` | [tumblr.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/tumblr.provider.ts) | да | + | — | + | — |
| twitch | `TwitchProvider` | [twitch.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/twitch.provider.ts) | да | + | — | — | — |
| vk | `VkProvider` | [vk.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/vk.provider.ts) | да | + | — | + | — |
| whop | `WhopProvider` | [whop.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/whop.provider.ts) | да | + | — | — | — |
| wordpress | `WordpressProvider` | [wordpress.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/wordpress.provider.ts) | да | + | — | — | — |
| x | `XProvider` | [x.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/x.provider.ts) | да | + | + | + | — |
| youtube | `YoutubeProvider` | [youtube.provider.ts](https://github.com/gitroomhq/postiz-app/blob/b4b7d80fe2d9bcb72fc6465af070c084d038ec96/libraries/nestjs-libraries/src/integrations/social/youtube.provider.ts) | да | + | + | + | — |

## Mixpost Lite

Реестр [`src/SocialProviderManager.php`](https://github.com/inovector/mixpost/blob/df57648b866310446703f5294350552b62735df5/src/SocialProviderManager.php) содержит ровно три зарегистрированных класса. Их методы публикации находятся в подключаемых traits; есть отдельные job импорта метрик, но не подтверждён общий inbox или social listening. Общий `MetaProvider` — базовый класс, не четвёртый канал.

| Ключ | Класс | Код публикации | Код метрик |
|---|---|---|---|
| `twitter` | [TwitterProvider](https://github.com/inovector/mixpost/blob/df57648b866310446703f5294350552b62735df5/src/SocialProviders/Twitter/TwitterProvider.php) | [trait](https://github.com/inovector/mixpost/blob/df57648b866310446703f5294350552b62735df5/src/SocialProviders/Twitter/Concerns/ManagesResources.php) | [job](https://github.com/inovector/mixpost/blob/df57648b866310446703f5294350552b62735df5/src/SocialProviders/Twitter/Jobs/ImportTwitterPostsJob.php) |
| `facebook_page` | [FacebookPageProvider](https://github.com/inovector/mixpost/blob/df57648b866310446703f5294350552b62735df5/src/SocialProviders/Meta/FacebookPageProvider.php) | [trait](https://github.com/inovector/mixpost/blob/df57648b866310446703f5294350552b62735df5/src/SocialProviders/Meta/Concerns/ManagesFacebookPageResources.php) | [job](https://github.com/inovector/mixpost/blob/df57648b866310446703f5294350552b62735df5/src/SocialProviders/Meta/Jobs/ImportFacebookInsightsJob.php) |
| `mastodon` | [MastodonProvider](https://github.com/inovector/mixpost/blob/df57648b866310446703f5294350552b62735df5/src/SocialProviders/Mastodon/MastodonProvider.php) | [trait](https://github.com/inovector/mixpost/blob/df57648b866310446703f5294350552b62735df5/src/SocialProviders/Mastodon/Concerns/ManagesResources.php) | [job](https://github.com/inovector/mixpost/blob/df57648b866310446703f5294350552b62735df5/src/SocialProviders/Mastodon/Jobs/ImportMastodonPostsJob.php) |

Команды для повторной сверки по фиксированным checkout (без исполнения их кода):

```sh
rg --files libraries/nestjs-libraries/src/integrations/social | rg '\.provider\.ts$' | sort
rg '^  new .*Provider\(' libraries/nestjs-libraries/src/integrations/integration.manager.ts
rg "=> .*Provider::class" src/SocialProviderManager.php
```

Первую и вторую запускать в корне Postiz, третью — Mixpost. Проверять также классы наследников и traits; совпадение файлов не подтверждает поддерживаемые форматы и статус платформенного API.
