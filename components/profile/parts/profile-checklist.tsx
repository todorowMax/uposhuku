// Закріплений верх редактора профілю: скільки обов'язкового лишилось і що саме. Стилі: .pe-checklist у profile-editor.css.

import { Check } from "@/components/icons";
import type { ProfileEditor } from "@/components/profile/use-profile-editor";

export namespace ProfileChecklistTypes {
  export type Props = Pick<ProfileEditor, "checks" | "done">;
}

export const ProfileChecklist = ({ checks, done }: ProfileChecklistTypes.Props) => {
  const left = checks.length - done;
  return (
    <div className="pe-checklist">
      <p role="status" className="pe-checklist-title">
        {left ? `Залишилось заповнити: ${left} з ${checks.length}` : "Усе обов'язкове заповнено"}
      </p>
      <ul className="pe-checks" aria-label="Обов'язкові поля">
        {checks.map(([label, ok]) => (
          <li key={label} data-ok={ok || undefined}>
            {ok ? <Check className="size-3" aria-hidden /> : <span aria-hidden className="pe-check-dot" />}
            {label}
            <span className="sr-only">{ok ? ": заповнено" : ": не заповнено"}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};
