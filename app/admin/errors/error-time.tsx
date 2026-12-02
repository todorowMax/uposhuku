const TIME = new Intl.DateTimeFormat("uk-UA", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "Europe/Kyiv",
});

namespace ErrorTimeTypes {
  export type Props = { timestamp: number };
}

export const ErrorTime = ({ timestamp }: ErrorTimeTypes.Props) => (
  <time dateTime={new Date(timestamp).toISOString()}>{TIME.format(timestamp)}</time>
);
