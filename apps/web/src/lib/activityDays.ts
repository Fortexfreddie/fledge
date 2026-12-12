/**
 * Weekly-practice day keys (Phase B1).
 *
 * One rule for every stored timestamp (reflections and lesson completions):
 * a day is the user's LOCAL calendar day. `localDayKey` converts an ISO
 * timestamp to the local YYYY-MM-DD it falls on, using the same local
 * component extraction everywhere — never UTC slicing.
 */

export function localDayKeyFromDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function localDayKey(isoTimestamp: string): string | null {
  const time = Date.parse(isoTimestamp);
  if (!Number.isFinite(time)) return null;
  return localDayKeyFromDate(new Date(time));
}

/** Local day keys for Mon..Sun of the week containing `now` (local calendar arithmetic, DST-safe via setDate on local components). */
export function currentWeekDayKeys(now = new Date()): string[] {
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  monday.setDate(monday.getDate() - ((now.getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, index) => {
    const day = new Date(monday);
    day.setDate(monday.getDate() + index);
    return localDayKeyFromDate(day);
  });
}

/** Set of local day keys with any recorded learning activity. */
export function activityDayKeys(input: {
  completedAt: Record<string, string>;
  reflections: { createdAt: string }[];
}): Set<string> {
  const keys = new Set<string>();
  for (const at of Object.values(input.completedAt)) {
    const key = localDayKey(at);
    if (key) keys.add(key);
  }
  for (const reflection of input.reflections) {
    const key = localDayKey(reflection.createdAt);
    if (key) keys.add(key);
  }
  return keys;
}
