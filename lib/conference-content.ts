import { userApi } from "@/lib/user-auth";

export type ConferenceHall = {
  _id: string;
  conferenceId: string | { _id: string; conferenceName?: string };
  hallName: string;
  streamLink: string;
  status: "Active" | "Inactive";
  createdAt?: string;
  updatedAt?: string;
};

type HallResponse = {
  success: boolean;
  message: string;
  data: ConferenceHall;
};

type HallsResponse = {
  success: boolean;
  message: string;
  data: ConferenceHall[];
};

export async function fetchActiveConferenceHalls(conferenceId: string) {
  const response = await userApi<HallsResponse>(
    `/conferences/${encodeURIComponent(conferenceId)}/halls/active/all`,
    {},
    true,
  );
  return Array.isArray(response.data) ? response.data : [];
}

export async function fetchConferenceHall(
  conferenceId: string,
  hallId: string,
) {
  const response = await userApi<HallResponse>(
    `/conferences/${encodeURIComponent(conferenceId)}/halls/${encodeURIComponent(hallId)}`,
    {},
    true,
  );
  return response.data;
}
