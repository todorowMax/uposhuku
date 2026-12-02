import Link from "next/link";

namespace JournalFeedbackTypes {
  export type Props = { state: "unavailable" | "failed"; href: string };
}

export const JournalFeedback = ({ state, href }: JournalFeedbackTypes.Props) => (
  <div className="adm-empty">
    <p>{state === "unavailable" ? "Базу телеметрії не підключено." : "Не вдалося завантажити журнал помилок."}</p>
    <Link href={href} className="adm-jump">Спробувати ще раз</Link>
  </div>
);
