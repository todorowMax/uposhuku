import type { ReactNode, Ref } from "react";

export namespace RequestTextMirrorTypes {
  export type Props = {
    text: string;
    mentions: { start: number; end: number }[];
    ref: Ref<HTMLDivElement>;
  };
}

/** Підкреслення слів, з яких узяті теги, без зміни самого поля вводу. */
export const RequestTextMirror = ({ text, mentions, ref }: RequestTextMirrorTypes.Props) => {
  const parts: ReactNode[] = [];
  let cursor = 0;
  for (const mention of mentions) {
    if (mention.start < cursor) continue;
    parts.push(text.slice(cursor, mention.start));
    parts.push(<mark key={mention.start} className="composer-mention">{text.slice(mention.start, mention.end)}</mark>);
    cursor = mention.end;
  }
  parts.push(text.slice(cursor));
  if (text.endsWith("\n")) parts.push(" ");
  return <div ref={ref} aria-hidden className="composer-input composer-mirror text-base leading-6">{parts}</div>;
};
