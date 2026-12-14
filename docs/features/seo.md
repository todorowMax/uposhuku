# SEO pages

## Іконки та поширення

- Значки вкладки й Apple Touch — `app/favicon.ico`, `app/icon.svg` і `app/apple-icon.png`; значки вебзастосунку й адаптивний maskable варіант перелічені в `app/manifest.ts`. Маніфест не додає автономної роботи або service worker.
- SVG та ICO мають спільне біле кругле тло, щоб знак було видно на темних і світлих вкладках.
- Зображення для Open Graph і Twitter — `/og-findlyfy-v2.png` (1200 × 630); окремі метадані профілю й запиту явно використовують той самий файл. Версія в імені допомагає сервісам отримати оновлене зображення.

Server-rendered pages for search, outside the map layout (no MapLibre). Indexing as a whole is closed until the owner
turns it on (see "Switch").

## Pages

| URL | Route | What it renders |
| --- | --- | --- |
| `/pro-servis` | `app/(site)/pro-servis` | Сторінка збережена для доопрацювання, але закрита: прямий запит повертає 404, посилання з контактів прибрано, у sitemap її немає. |
| `/p/<id>` (direct visit, refresh, search) | `app/(site)/p/[id]` | `h1` with the name, specialty, city, bio, tags (links to the catalog), works, reviews (verified ones marked). `ProfilePage` + `Person` JSON-LD, `knowsAbout` from tags, `aggregateRating` only from verified reviews and only when there is one. Unknown or unpublished profile: 404 |
| Profile opened from the map | `components/profile/profile-view-host.tsx` | Opens the profile as a local dialog with the existing layer history. The map URL, viewport and form stay in place. The intercepting route remains available for older in-app navigation. |
| `/poslugy/<tag>` and `/poslugy/<tag>/<city>` | `app/(site)/poslugy` | `h1` like "Розробка лендингів у Львові", performers visible on the map for the tag (and city), open public requests count, median budget, neighbouring cities, related tags, `BreadcrumbList` + `ItemList`. Unknown tag or city: 404 |
| `/` | `app/(map)/page.tsx` | Adds `Organization` and `WebSite` JSON-LD only. No visible change |
| `/zapyt/<id>` | `app/zapyt` | See `docs/features/requests.md` |

## Own profile

The signed-in performer sees the profile the way others do, and edits it from there.

- `openMyProfile()` (`lib/profile/my-profile.ts`) is what "Мій профіль" in the account menu and the sign-in after "Зʼявитися на карті" call.
  `components/profile/my-profile-sync.tsx` waits for the session and the saved profile, then opens the profile over the map when it is
  published, otherwise the editor (draft, hidden or missing profiles are invisible to others, and the editor lists what is missing).
- Buttons that say "create", "finish" or "edit" the profile still open the editor directly (`profileEditorStore`).
- On the own profile over the map the texts, photo, works and tags come from the saved client profile (`lib/profile/own-performer.ts`), so an edit
  shows at once; stats and tier stay from the server. No direct-chat polling and no `performer_profile_opened` event for your own view. A profile
  hidden from the editor while this view is open shows a notice.
- No "write to yourself": the dialog shows "Редагувати профіль", and the server page `/p/<id>` swaps "Описати задачу на карті" for
  "Редагувати профіль" (`/?open=edit-profile`) when the session user is the owner. Crawlers have no cookie and get the public page.

## Rules

- Public profile DTO: `lib/profile/public.ts` (`PublicProfile`), explicit field list, no email, user id internals or coordinates. Photo only as an
  `/api/uploads/...` URL; a legacy data URL is never inlined (initials are drawn instead). Moving photos to R2 is a follow-up.
- Catalog performers are the ones on the map: published profile and placement tier 2 or higher (same rule as `/api/map/performers`).
  Requests counted: open, author allowed sharing (`channel_opt_in`), tagged with the tag (and city). Median budget is over those with a budget.
- Catalog slugs and headings: `lib/tags/catalog.ts` (slug defaults to the tag id; heading defaults to the tag label). City locative:
  `cityLocative` in `lib/map/cities.ts`. Pure logic: `lib/seo/catalog.ts`; data: `lib/server/catalog-repo.ts`.
- A catalog page is indexable with 3 or more real performers (`MIN_INDEXABLE_PERFORMERS`; `demo-` seed users do not count), otherwise
  `noindex, follow`. `app/sitemap.ts` lists profiles and only the indexable catalog pages.
- New tags need no catalog work: a tag without a written heading uses its label. Add a heading in `lib/tags/catalog.ts` when the label reads badly with "у <місті>".

## Switch

`lib/seo/indexing.ts`: open only with `DEPLOY_ENV=production` and `SEO_INDEXING=on`. Closed everywhere else; pages here never override that
(a thin catalog page uses `siteRobots()` while closed).
