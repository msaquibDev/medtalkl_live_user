import { userApi } from "@/lib/user-auth";

export type ConferenceRegistrationStatus =
  | "PendingPayment"
  | "Confirmed"
  | "PaymentFailed"
  | "Cancelled";
export type PaymentStatus = "NotRequired" | "Pending" | "Success" | "Failed";
export type ConferenceRegistration = {
  _id: string;
  conferenceId: string | {
    _id: string;
    conferenceName?: string;
    status?: "Upcoming" | "Live" | "Past" | "Recorded" | "Unknown";
    dynamicStatus?: "Upcoming" | "Live" | "Past" | "Recorded" | null;
    category?: string | null;
    startDateTime?: string;
    endDateTime?: string;
    venue?: string;
    conferenceType?: "Paid" | "Free" | "Restricted";
    amount?: number;
    banner?: string | null;
    image?: string | null;
  };
  conferenceType: "Paid" | "Free" | "Restricted";
  registrationStatus: ConferenceRegistrationStatus;
  paymentStatus: PaymentStatus;
  amount?: number;
  currency?: string;
  cashfreeOrderId?: string | null;
};
export type RegistrationResponse = { success: boolean; message: string; data: ConferenceRegistration };
export type RegistrationListResponse = { success: boolean; message: string; data: ConferenceRegistration[] };
export type CashfreeOrder = { registrationId: string; registrationNumber: string; orderId: string; paymentSessionId: string; orderStatus: string; amount: number; currency: string; paymentGateway: string };
export type CashfreeOrderResponse = { success: boolean; message: string; data: CashfreeOrder };

export function conferenceIdFromRegistration(registration: ConferenceRegistration) {
  return typeof registration.conferenceId === "string" ? registration.conferenceId : registration.conferenceId._id;
}
export function canAccessConferenceRegistration(registration: ConferenceRegistration) {
  if (registration.registrationStatus !== "Confirmed") return false;
  if (registration.conferenceType === "Paid") return registration.paymentStatus === "Success";
  return registration.paymentStatus === "NotRequired";
}
export async function fetchMyRegistrations() {
  const response = await userApi<RegistrationListResponse>("/conference-registrations/my?limit=100", {}, true);
  return Array.isArray(response.data) ? response.data : [];
}
export async function findExistingRegistration(conferenceId: string) {
  const registrations = await fetchMyRegistrations();
  return registrations.find((registration) => conferenceIdFromRegistration(registration) === conferenceId) || null;
}
export async function validateConferenceCoupon(conferenceId: string, couponCode: string) {
  return userApi<{ success: boolean; message: string; data?: unknown }>(
    `/conference-registrations/${encodeURIComponent(conferenceId)}/validate-coupon`,
    { method: "POST", body: JSON.stringify({ couponCode }) },
    true,
  );
}
export async function registerFreeOrRestricted(conferenceId: string, couponCode?: string) {
  return userApi<RegistrationResponse>(
    `/conference-registrations/${encodeURIComponent(conferenceId)}/register`,
    { method: "POST", body: couponCode ? JSON.stringify({ couponCode }) : undefined },
    true,
  );
}
export async function createCashfreeOrder(conferenceId: string) {
  const response = await userApi<CashfreeOrderResponse>(
    "/payments/cashfree/create-order",
    { method: "POST", body: JSON.stringify({ conferenceId }) },
    true,
  );
  return response.data;
}
export async function verifyCashfreeOrder(orderId: string) {
  const pendingVerification = cashfreeVerifications.get(orderId);
  if (pendingVerification) return pendingVerification;

  const request = requestCashfreeOrderVerification(orderId);
  cashfreeVerifications.set(orderId, request);
  try {
    return await request;
  } finally {
    if (cashfreeVerifications.get(orderId) === request) {
      cashfreeVerifications.delete(orderId);
    }
  }
}

const cashfreeVerifications = new Map<
  string,
  ReturnType<typeof requestCashfreeOrderVerification>
>();

async function requestCashfreeOrderVerification(orderId: string) {
  const response = await userApi<{
    success: boolean;
    message: string;
    data:
      | ConferenceRegistration
      | { orderId: string; orderStatus: string; registrationStatus: ConferenceRegistrationStatus; paymentStatus: PaymentStatus };
  }>(
    "/payments/cashfree/verify",
    { method: "POST", body: JSON.stringify({ orderId }) },
    true,
  );
  if ("_id" in response.data) {
    const registration = response.data as ConferenceRegistration;
    if (
      registration.registrationStatus === "Confirmed" &&
      registration.paymentStatus === "Success"
    ) {
      return { type: "success" as const, registration };
    }
    if (
      registration.registrationStatus === "PaymentFailed" ||
      registration.paymentStatus === "Failed"
    ) {
      return { type: "failed" as const, message: response.message, registration };
    }
    return {
      type: "pending" as const,
      orderId,
      orderStatus: "ACTIVE",
      registrationStatus: registration.registrationStatus,
      paymentStatus: registration.paymentStatus,
      registration,
    };
  }
  const data = response.data as {
    orderId: string;
    orderStatus: string;
    registrationStatus: ConferenceRegistrationStatus;
    paymentStatus: PaymentStatus;
  };
  if (
    data.registrationStatus === "PaymentFailed" ||
    data.paymentStatus === "Failed"
  ) {
    return { type: "failed" as const, message: response.message };
  }
  return { type: "pending" as const, ...data };
}
export async function getPaymentStatus(registrationId: string) {
  return userApi<{
    success: boolean;
    message: string;
    data: {
      registrationId: string;
      conferenceId?: string;
      registrationStatus: ConferenceRegistrationStatus;
      paymentStatus: PaymentStatus;
    };
  }>(`/payments/${encodeURIComponent(registrationId)}`, {}, true);
}
