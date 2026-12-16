import { userApi } from "@/lib/user-auth";
import type { ConferenceCardItem } from "@/lib/catalog/model";
import type { ConferenceCategory } from "@/lib/conference-time";

export { conferenceCategory } from "@/lib/conference-time";

export type PublicConference = {
  _id: string;
  id?: string;
  conferenceName: string;
  specialityId?: string | { _id: string; specialityName: string };
  startDateTime?: string;
  endDateTime?: string;
  venue?: string;
  conferenceType: "Paid" | "Free" | "Restricted";
  amount?: number | null;
  image?: string;
  banner?: string;
  brochureUpload?: string;
  conferenceDetail?: string;
  status?: "Active" | "Inactive";
  dynamicStatus?: "Upcoming" | "Live" | "Past" | null;
};

export type PublicConferenceResponse = {
  success: boolean;
  message: string;
  data: PublicConference[];
};

function formatDateTime(value?: string) {
  if (!value || !Number.isFinite(Date.parse(value))) return null;
  const date = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
  const time = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(new Date(value));
  return `${date} | ${time}`;
}

export function toConferenceCard(
  item: PublicConference,
  category: ConferenceCategory | null,
): ConferenceCardItem {
  const start = formatDateTime(item.startDateTime);
  const end = formatDateTime(item.endDateTime);
  const speciality = typeof item.specialityId === "object"
    ? item.specialityId.specialityName
    : undefined;
  return {
    id: item.id || item._id,
    apiId: item.id || item._id,
    name: item.conferenceName,
    start: start ? `${start} IST` : "Date to be announced",
    end: end ? `${end} IST` : undefined,
    venue: item.venue || "Venue to be announced",
    banner: item.banner || item.image,
    agenda: item.brochureUpload,
    speciality,
    amount: item.amount == null ? "Free" : String(item.amount),
    type: item.conferenceType,
    status: category || "Unknown",
    attendees: 0,
    details: item.conferenceDetail,
  };
}

export async function fetchPublicConferences({
  type,
}: {
  type: string;
}) {
  const query = new URLSearchParams({
    sortBy: "startDateTime",
    order: "asc",
  });
  const path = type === "All"
    ? `/conferences/public/all?${query}`
    : `/conferences/public/type/${encodeURIComponent(type)}/all?${query}`;
  return userApi<PublicConferenceResponse>(path);
}

export async function fetchPublicConference(id: string) {
  const response = await userApi<{ success: boolean; message: string; data: PublicConference }>(
    `/conferences/public/${encodeURIComponent(id)}`,
  );
  return response.data;
}
