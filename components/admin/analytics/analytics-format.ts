const DATE = new Intl.DateTimeFormat("uk-UA", {
  timeZone: "Europe/Kyiv", dateStyle: "short", timeStyle: "short",
});
const PERCENT = new Intl.NumberFormat("uk-UA", { style: "percent", maximumFractionDigits: 1 });

export const analyticsPeriodLabel = (since: number, until: number) =>
  `З ${DATE.format(since)} до ${DATE.format(until)} за Києвом`;

export const analyticsShare = (count: number, total: number) => total ? PERCENT.format(count / total) : "Недостатньо даних";
