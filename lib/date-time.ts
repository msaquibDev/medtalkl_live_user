const CONFERENCE_TIME_ZONE = "Asia/Kolkata";

const conferenceDateFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: CONFERENCE_TIME_ZONE,
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const conferenceTimeFormatter = new Intl.DateTimeFormat("en-IN", {
  timeZone: CONFERENCE_TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function formatDateTime(value?: string | null): string | null {
  if (!value) return null;
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return null;
  const date = new Date(timestamp);
  return `${conferenceDateFormatter.format(date)} | ${conferenceTimeFormatter.format(date)}`;
}
