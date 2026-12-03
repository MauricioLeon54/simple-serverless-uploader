/** `<stage>-YYYY-MM-DD_HH.mm` in the given time zone, the tag format the release scripts already push. */
export function formatReleaseTag(stage: string, date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes): string => parts.find(candidate => candidate.type === type)?.value ?? '';
  return `${stage}-${part('year')}-${part('month')}-${part('day')}_${part('hour')}.${part('minute')}`;
}
