import type { Metadata } from "next";
import Link from "next/link";
import styles from "./not-found.module.css";

export const metadata: Metadata = { title: "Сторінку не знайдено", robots: { index: false } };

const NotFound = () => (
  <main className="space-surface relative isolate grid min-h-svh items-end justify-items-center px-4 pt-72 pb-12 text-center sm:px-8 sm:pb-16">
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden select-none">
      <span className={styles.code}>404</span>
      <div className={styles.globe} />
    </div>
    <div className="relative w-full max-w-sm rounded-2xl bg-surface px-6 py-6 shadow-lg sm:px-8">
      <h1 className="text-2xl font-semibold text-ink">Сторінку не знайдено</h1>
      <p className="mt-2 text-sm leading-relaxed text-ink-muted">Можливо, посилання застаріло або в адресі є помилка.</p>
      <Link href="/" className="auth-primary mt-5 px-5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink">
        Повернутися на карту
      </Link>
    </div>
  </main>
);

export default NotFound;
