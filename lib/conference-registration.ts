import { userApi } from "@/lib/user-auth";

export type ConferenceRegistrationStatus =
  | "PendingPayment"
  | "Confirmed"
  | "PaymentFailed"
  | "Cancelled";
export type PaymentStatus = "NotRequired" | "Pending" | "Success" | "Failed";
export type ConferenceRegistration = {
  _id: string;
  conferenceId: string | { _id: string; conferenceName?: string; conferenceType?: "Paid" | "Free" | "Restricted"; amount?: number; banner?: string | null; image?: string | null };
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
  if ("registrationStatus" in response.data && "paymentStatus" in response.data) {
    const data = response.data as { orderId: string; orderStatus: string; registrationStatus: ConferenceRegistrationStatus; paymentStatus: PaymentStatus };
    return { type: "pending" as const, ...data };
  }
  const registration = response.data as ConferenceRegistration;
  if (registration.registrationStatus === "Confirmed" && registration.paymentStatus === "Success") {
    return { type: "success" as const, registration };
  }
  return { type: "failed" as const, message: response.message };
}
export async function getPaymentStatus(registrationId: string) {
  return userApi<{
    success: boolean;
    message: string;
    data: { registrationId: string; registrationStatus: ConferenceRegistrationStatus; paymentStatus: PaymentStatus };
  }>(`/payments/${encodeURIComponent(registrationId)}`, {}, true);
}
