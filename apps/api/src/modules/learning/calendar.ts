/** Calendar arithmetic operates on local date labels, never on 24-hour offsets
 * from a local instant. That preserves one learning day across DST changes. */
export function localLearningDate(now: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const part = (type: string) => parts.find(part => part.type === type)!.value;
  return `${part('year')}-${part('month')}-${part('day')}`;
}
export function addLearningDays(date: string, amount: number): string {
  const value = new Date(`${date}T12:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + amount);
  return value.toISOString().slice(0, 10);
}
export function learningStreak(dates: string[], today: string) {
  const ordered = [...new Set(dates)].filter(date => date <= today).sort();
  const seen = new Set(ordered);
  let best = 0, run = 0, previous = '';
  for (const date of ordered) {
    run = previous && addLearningDays(previous, 1) === date ? run + 1 : 1;
    best = Math.max(best, run);
    previous = date;
  }
  let current = 0;
  let cursor = seen.has(today) ? today : addLearningDays(today, -1);
  while (seen.has(cursor)) { current++; cursor = addLearningDays(cursor, -1); }
  return { current, best, creditedToday: seen.has(today), week: Array.from({ length: 7 }, (_, index) => {
    const date = addLearningDays(today, index - 6);
    return { date, credited: seen.has(date) };
  }) };
}
