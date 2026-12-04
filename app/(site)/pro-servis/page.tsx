import type { Metadata } from "next";
import { ArrowDownRight, ArrowRight, ArrowUpRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { JsonLd } from "@/components/seo/json-ld";
import { pageLinkClass } from "@/components/site-page/site-shell";
import { aboutPageJsonLd } from "@/lib/seo/json-ld";
import { siteUrl } from "@/lib/server/env";

const TITLE = "Про Findlyfy — виконавці й задачі на карті України";
const DESCRIPTION = "Опишіть, що потрібно перевірити, виправити чи налаштувати. На Findlyfy виконавці можуть відгукнутися на вашу задачу.";
const PATH = "/pro-servis";
const LANDING_PUBLISHED: boolean = false;
const SOCIAL_IMAGE = { url: "/og-findlyfy-v2.png", width: 1200, height: 630, alt: "Findlyfy" };

// Адреса для JSON-LD відома воркеру під час запиту.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: TITLE,
  description: DESCRIPTION,
  alternates: { canonical: PATH },
  openGraph: {
    title: TITLE,
    description: DESCRIPTION,
    siteName: "Findlyfy",
    locale: "uk_UA",
    type: "website",
    url: PATH,
    images: [SOCIAL_IMAGE],
  },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [SOCIAL_IMAGE.url] },
};

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-accent-ink";
const EXAMPLES = [
  "Налаштувати передачу заявок із сайту до Google Таблиць",
  "Виправити форму, яка не надсилає заявки",
];
const FOOTER = [
  { href: "/legal/terms", label: "Умови" },
  { href: "/legal/privacy", label: "Конфіденційність" },
];

const LandingMap = () => (
  <figure className="grid content-between gap-5 overflow-hidden rounded-xl bg-surface p-5 md:p-7">
    <figcaption className="flex items-center gap-2 text-sm font-semibold text-ink">
      <span aria-hidden="true" className="size-2 rounded-full bg-brand" />
      Приклад задачі на карті
    </figcaption>
    <picture>
      <source media="(max-width: 639px)" srcSet="/map/landing-ukraine-mobile.webp" />
      <Image
        src="/map/landing-ukraine.webp"
        alt="Карта України з позначкою задачі біля Києва"
        width={840}
        height={492}
        className="block h-auto w-full rounded-lg"
        loading="eager"
        unoptimized
      />
    </picture>
    <div className="flex items-start gap-3 rounded-lg border border-line bg-brand-ink p-4">
      <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-md bg-hover-blue text-ink">
        <ArrowDownRight className="size-4" />
      </span>
      <p className="grid gap-0.5 text-sm font-semibold">
        Перевірити, чи працює запис з iPhone
        <span className="font-normal text-ink-muted">Клієнти не можуть обрати час у формі.</span>
      </p>
    </div>
  </figure>
);

const LandingContent = () => (
  <div className="min-h-dvh bg-brand-ink text-ink">
    <JsonLd data={aboutPageJsonLd({ site: siteUrl(), path: PATH, name: TITLE, description: DESCRIPTION })} />
    <a href="#main" className="skip-link">Перейти до змісту</a>
    <div className="mx-auto max-w-7xl px-5 md:px-10">
      <header className="flex items-center justify-between gap-4 border-b border-line py-4">
        <Link prefetch={false} href="/" className={`inline-flex min-h-11 items-center gap-2.5 rounded-sm text-lg font-bold ${FOCUS}`}>
          <Image src="/logo.svg" alt="" width={30} height={30} unoptimized />
          Findlyfy
        </Link>
        <Link prefetch={false} href="/" className={`inline-flex min-h-11 items-center gap-2 text-sm ${pageLinkClass}`}>
          На карту <ArrowUpRight aria-hidden="true" className="size-4" />
        </Link>
      </header>

      <main id="main" tabIndex={-1}>
        <section aria-labelledby="landing-heading" className="grid gap-8 py-9 md:grid-cols-2 md:items-center md:gap-12 md:py-16">
          <div className="grid gap-6">
            <div className="grid gap-4">
              <p className="text-sm font-semibold text-accent-ink">Виконавці на карті України</p>
              <h1 id="landing-heading" className="text-4xl leading-none font-bold tracking-tight md:text-6xl">
                Знайдіть людину під конкретну задачу
              </h1>
              <p className="max-w-md text-base leading-relaxed text-ink-muted md:text-lg">
                Опишіть, що потрібно перевірити, виправити або налаштувати. Виконавці зможуть відгукнутися, а ви — переглянути їхні роботи.
              </p>
            </div>
            <div className="grid justify-items-stretch gap-3 md:flex md:flex-wrap">
              <Link prefetch={false} href="/?open=compose" className={`auth-primary px-5 ${FOCUS}`}>
                Описати задачу <ArrowRight aria-hidden="true" className="size-4" />
              </Link>
              <Link prefetch={false} href="/?open=work" className={`auth-secondary ${FOCUS}`}>
                Хочу брати задачі <ArrowUpRight aria-hidden="true" className="size-4" />
              </Link>
            </div>
          </div>
          <LandingMap />
        </section>

        <section aria-labelledby="landing-examples" className="grid gap-4 border-t border-line py-8 md:py-9">
          <h2 id="landing-examples" className="text-2xl font-bold">Що ще можна доручити</h2>
          <ul className="grid gap-3 md:grid-cols-2 md:gap-4">
            {EXAMPLES.map((example) => (
              <li key={example} className="border-l-2 border-line py-1 pl-4 font-semibold">
                {example}
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="landing-steps" className="grid gap-4 border-t border-line py-8 md:py-9">
          <h2 id="landing-steps" className="text-2xl font-bold">Як це працює</h2>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="grid content-start gap-2 rounded-lg bg-surface p-4 md:p-5">
              <h3 className="text-base font-bold">Якщо шукаєте виконавця</h3>
              <p className="text-sm leading-relaxed text-ink-muted">
                Опишіть задачу. Коли отримаєте відгуки, перегляньте роботи виконавців і обговоріть деталі з тим, хто вам підходить.
              </p>
            </div>
            <div className="grid content-start gap-2 rounded-lg bg-surface p-4 md:p-5">
              <h3 className="text-base font-bold">Якщо хочете брати задачі</h3>
              <p className="text-sm leading-relaxed text-ink-muted">
                З опублікованим профілем можна відгукуватися на задачі. Розміщення на карті оплачується окремо.
              </p>
              <Link prefetch={false} href="/offer" className={`w-fit text-sm ${pageLinkClass}`}>Умови розміщення на карті</Link>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-line py-5">
        <nav aria-label="Документи" className="flex flex-wrap gap-x-5 gap-y-2">
          {FOOTER.map(({ href, label }) => (
            <Link key={href} prefetch={false} href={href} className={`inline-flex min-h-11 items-center text-sm ${pageLinkClass}`}>{label}</Link>
          ))}
        </nav>
      </footer>
    </div>
  </div>
);

// Сторінку збережено для подальшої роботи, але до її готовності вона недоступна.
export default function LandingPage() {
  if (!LANDING_PUBLISHED) notFound();
  return <LandingContent />;
}
