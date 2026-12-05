import type { Metadata } from "next";
import { DraftLinkEntry } from "@/components/composer/draft-link-entry";

export const metadata: Metadata = {
  title: "Запит за посиланням · Findlyfy",
  description: "Відкрийте запит на Findlyfy, перевірте опис і опублікуйте.",
  alternates: { canonical: "/draft-request" },
  robots: { index: false, follow: false },
};

const DraftRequestPage = () => (
  <>
    <h1 className="sr-only">Запит за посиланням</h1>
    <DraftLinkEntry />
  </>
);
export default DraftRequestPage;
