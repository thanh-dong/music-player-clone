export function todayHCM(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });
}

export function yesterdayHCM(): string {
  const todayStr = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Ho_Chi_Minh" });
  const d = new Date(`${todayStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/** Milliseconds from now until HH:MM fires in the given timezone (next occurrence). */
export function msUntilHHMM(hhmm: string, timezone: string): number {
  const now = new Date();
  const [targetHour, targetMin] = hhmm.split(":").map(Number);

  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const nowH = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  const nowM = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  const nowS = Number(parts.find((p) => p.type === "second")?.value ?? 0);

  const nowTotalSeconds = nowH * 3600 + nowM * 60 + nowS;
  const targetTotalSeconds = (targetHour ?? 0) * 3600 + (targetMin ?? 0) * 60;

  let diffSeconds = targetTotalSeconds - nowTotalSeconds;
  if (diffSeconds <= 0) {
    diffSeconds += 24 * 3600; // fires tomorrow
  }
  return diffSeconds * 1000;
}

export function isoWeekHCM(): string {
  // Get current date in HCM timezone
  const hcmDate = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Ho_Chi_Minh" }));

  // ISO week: the week containing the year's first Thursday is week 1.
  // Find the Thursday of the current week.
  const day = hcmDate.getDay(); // 0=Sun .. 6=Sat
  const diffToThursday = day === 0 ? -3 : 4 - day;
  const thursday = new Date(hcmDate);
  thursday.setDate(hcmDate.getDate() + diffToThursday);

  // ISO year is the year of that Thursday
  const isoYear = thursday.getFullYear();

  // Week 1 starts on the Monday of the week containing Jan 4
  const jan4 = new Date(isoYear, 0, 4);
  const jan4Day = jan4.getDay() || 7; // Convert Sun=0 to 7
  const week1Monday = new Date(jan4);
  week1Monday.setDate(jan4.getDate() - (jan4Day - 1));

  // Calculate week number
  const msPerDay = 86_400_000;
  const thursdayMs = Date.UTC(thursday.getFullYear(), thursday.getMonth(), thursday.getDate());
  const week1MondayMs = Date.UTC(
    week1Monday.getFullYear(),
    week1Monday.getMonth(),
    week1Monday.getDate(),
  );
  const weekNumber = Math.floor((thursdayMs - week1MondayMs) / (7 * msPerDay)) + 1;

  return `${isoYear}-W${String(weekNumber).padStart(2, "0")}`;
}
