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
  pagination?: { totalPages?: number };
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
  search = "",
}: {
  type: string;
  search?: string;
}) {
  if (search.trim()) {
    const all: PublicConference[] = [];
    const firstQuery = new URLSearchParams({ page: "1", limit: "100", search: search.trim(), sortBy: "startDateTime", order: "asc" });
    const first = await userApi<PublicConferenceResponse>(`/conferences/public?${firstQuery}`);
    all.push(...(Array.isArray(first.data) ? first.data : []));
    const totalPages = Math.max(1, first.pagination?.totalPages || 1);
    for (let page = 2; page <= totalPages; page += 1) {
      const query = new URLSearchParams({ page: String(page), limit: "100", search: search.trim(), sortBy: "startDateTime", order: "asc" });
      const response = await userApi<PublicConferenceResponse>(`/conferences/public?${query}`);
      if (Array.isArray(response.data)) all.push(...response.data);
    }
    return { ...first, data: all };
  }
  const path = type === "All"
    ? "/conferences/public/all"
    : `/conferences/public/type/${encodeURIComponent(type)}/all`;
  return userApi<PublicConferenceResponse>(path);
}

export async function fetchPublicConference(id: string) {
  const response = await userApi<{ success: boolean; message: string; data: PublicConference }>(
    `/conferences/public/${encodeURIComponent(id)}`,
  );
  return response.data;
}
