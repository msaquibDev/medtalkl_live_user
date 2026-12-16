export type ConferenceCategory = "Live" | "Upcoming" | "Past";

export function conferenceCategory(
  conference: { startDateTime?: string; endDateTime?: string },
  now: number,
): ConferenceCategory | null {
  const start = conference.startDateTime ? Date.parse(conference.startDateTime) : NaN;
  const end = conference.endDateTime ? Date.parse(conference.endDateTime) : NaN;
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start) return null;
  if (now < start) return "Upcoming";
  if (now <= end) return "Live";
  return "Past";
}
