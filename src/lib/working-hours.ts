function wallMinutesInZone(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  return hour * 60 + minute;
}

function parseClock(hhmm: string): number {
  const [h, m] = hhmm.trim().split(":").map((x) => Number(x));
  return h * 60 + m;
}

/** WORKING_HOURS like 09:00-20:00 in BUSINESS_TIMEZONE */
export function isWithinWorkingHours(
  now: Date,
  timeZone: string,
  workingHours: string,
): boolean {
  const [startRaw, endRaw] = workingHours.split("-");
  if (!startRaw || !endRaw) return true;
  const start = parseClock(startRaw);
  const end = parseClock(endRaw);
  const cur = wallMinutesInZone(now, timeZone);
  if (start <= end) {
    return cur >= start && cur < end;
  }
  return cur >= start || cur < end;
}

/** First instant after `now` when working hours begin (minute resolution). */
export function nextWorkingHoursOpen(
  now: Date,
  timeZone: string,
  workingHours: string,
): Date {
  const maxMs = 8 * 24 * 60 * 60 * 1000;
  for (let ms = 60 * 1000; ms <= maxMs; ms += 60 * 1000) {
    const t = new Date(now.getTime() + ms);
    const prev = new Date(t.getTime() - 60 * 1000);
    if (
      isWithinWorkingHours(t, timeZone, workingHours) &&
      !isWithinWorkingHours(prev, timeZone, workingHours)
    ) {
      return t;
    }
  }
  return new Date(now.getTime() + 24 * 60 * 60 * 1000);
}
