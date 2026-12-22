"use client";

import { useId } from "react";
import { SwitchField } from "@/components/ui/switch";
import { useChannelEnabled } from "@/lib/telegram/channel-client";

export namespace RequestAudienceTypes {
  export type Props = {
    shared: boolean;
    onChange: (shared: boolean) => void;
    className?: string;
  };
}

export const RequestAudience = ({ shared, onChange, className }: RequestAudienceTypes.Props) => {
  const id = useId();
  const channelEnabled = useChannelEnabled();
  const description = `${id}-description`;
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
            <>Запит побачать виконавці Findlyfy й усі, хто має посилання. {channelEnabled
              ? "Запит також може з’явитися в Telegram."
              : "Запит може з’явитися в Telegram, коли канал активний."}</>
          ) : "Запит побачать виконавці Findlyfy."}
        </span>
      )}
    />
  );
};
