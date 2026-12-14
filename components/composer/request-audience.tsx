"use client";

import { useId } from "react";
import { SwitchField } from "@/components/ui/switch";
import { useChannelEnabled } from "@/lib/telegram/channel-client";

export namespace RequestAudienceTypes {
  export type Props = {
    shared: boolean;
    onChange: (shared: boolean) => void;
    descriptionId?: string;
    className?: string;
  };
}

export const RequestAudience = ({ shared, onChange, descriptionId, className }: RequestAudienceTypes.Props) => {
  const id = useId();
  const channelEnabled = useChannelEnabled();
  const description = descriptionId ?? `${id}-description`;
  return (
    <SwitchField
      id={id}
      className={className}
      label="Зовнішній доступ"
      checked={shared}
      onCheckedChange={onChange}
      aria-label="Зовнішній доступ"
      aria-describedby={description}
      hint={(
        <span id={description}>
          {shared ? (
            <>Запит побачать виконавці Findlyfy та всі, хто має посилання. {channelEnabled ? "Ми можемо опублікувати його в Telegram." : "Коли канал працює, ми також можемо опублікувати запит у Telegram."}</>
          ) : "Запит побачать виконавці Findlyfy."}
        </span>
      )}
    />
  );
};
