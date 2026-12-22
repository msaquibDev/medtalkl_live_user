import { userApi } from "@/lib/user-auth";
import type { PublicConference } from "@/lib/public-conferences";
import type {
  ConferenceRegistrationStatus,
  PaymentStatus,
} from "@/lib/conference-registration";

export type ConferenceHall = {
  _id: string;
  conferenceId: string | { _id: string; conferenceName?: string };
  slug: string;
  hallName: string;
  streamLink?: string | null;
  videoThumbnail?: string | null;
  status: "Active" | "Inactive";
  createdAt?: string;
  updatedAt?: string;
};

export type RegisteredConferenceDetails = {
  conference: PublicConference;
  registration: {
    registrationNumber: string;
    conferenceType: "Paid" | "Free" | "Restricted";
    registrationStatus: ConferenceRegistrationStatus;
    paymentStatus: PaymentStatus;
    amount: number;
    currency: string;
    confirmedAt?: string | null;
    registeredAt: string;
  };
  halls: ConferenceHall[];
};

export async function fetchRegisteredConferenceDetails(conferenceSlug: string) {
  const response = await userApi<{
    success: boolean;
    message: string;
    data: RegisteredConferenceDetails;
  }>(
    `/conferences/slug/${encodeURIComponent(conferenceSlug)}/registered-details`,
    {},
    true,
  );
  if (
    response?.success !== true ||
    !response.data?.conference?._id ||
    !response.data.conference.slug ||
    !response.data.registration ||
    !Array.isArray(response.data.halls)
  ) {
    throw new Error(
      response?.message || "The registered conference response was incomplete.",
    );
  }
  return response.data;
}
