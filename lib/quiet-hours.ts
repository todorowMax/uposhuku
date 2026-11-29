const kyivClock = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Kyiv", hour: "numeric", hourCycle: "h23" });

export const kyivHour = (now: number): number => Number(kyivClock.format(now));

/** З 23:00 до 08:00 за Києвом. */
export const isQuietHour = (now: number): boolean => {
  const hour = kyivHour(now);
  return hour >= 23 || hour < 8;
};
