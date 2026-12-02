import { Field, Input, Textarea } from "@/components/ui/input";
import { PROFILE_LIMITS, type ProfileWork } from "@/lib/profile/types";

const WorkFields = ({ index, work }: { index: number; work?: ProfileWork }) => {
  const title = `work-title-${index}`;
  const description = `work-description-${index}`;
  const url = `work-url-${index}`;
  return (
    <fieldset className="grid gap-2">
      <legend className="text-sm font-semibold">Робота {index + 1}</legend>
      <Field label="Назва" htmlFor={title}>
        <Input id={title} name={title} maxLength={PROFILE_LIMITS.workTitle} defaultValue={work?.title} />
      </Field>
      <Field label="Опис" htmlFor={description}>
        <Textarea id={description} name={description} maxLength={PROFILE_LIMITS.workDescription} defaultValue={work?.description} />
      </Field>
      <Field label="Посилання на роботу" htmlFor={url}>
        <Input id={url} name={url} type="url" maxLength={PROFILE_LIMITS.url} defaultValue={work?.url} />
      </Field>
    </fieldset>
  );
};

export const TeamPortfolioFields = ({ works }: { works: ProfileWork[] }) => (
  <details>
    <summary className="cursor-pointer rounded-sm text-sm font-semibold focus-visible:outline-2 focus-visible:outline-brand">
      Портфоліо ({works.length} із {PROFILE_LIMITS.works})
    </summary>
    <p className="adm-muted mt-2">Щоб прибрати роботу, очистьте її поля.</p>
    <div className="mt-3 grid gap-6 sm:grid-cols-2">
      {Array.from({ length: PROFILE_LIMITS.works }, (_, index) => (
        <WorkFields key={`work-${index}`} index={index} work={works[index]} />
      ))}
    </div>
  </details>
);
