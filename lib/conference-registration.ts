import {
  load,
  type CashfreeCheckoutResult,
} from "@cashfreepayments/cashfree-js";
import { userApi, USER_API_BASE } from "@/lib/user-auth";

export type ConferenceRegistrationStatus =
  | "PendingPayment"
  | "Confirmed"
  | "PaymentFailed"
  | "Cancelled";
export type PaymentStatus = "NotRequired" | "Pending" | "Success" | "Failed";
export type ConferenceRegistration = {
  _id: string;
  slug?: string;
  conferenceId: string | {
    _id: string;
    slug?: string;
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
export type RegistrationListResponse = {
  success: boolean;
  message: string;
  data: ConferenceRegistration[];
  pagination?: { totalPages?: number; hasNextPage?: boolean };
};
export type CashfreeOrder = { registrationId: string; registrationNumber: string; orderId: string; paymentSessionId: string; orderStatus: string; amount: number; currency: string; paymentGateway: string };
export type CashfreeOrderResponse = { success: boolean; message: string; data: CashfreeOrder };

type CashfreeVerificationPayload = {
  _id?: string;
  orderId?: string;
  cashfreeOrderId?: string | null;
  orderStatus?: string;
  registrationStatus?: ConferenceRegistrationStatus;
  paymentStatus?: PaymentStatus;
  amount?: number;
  currency?: string;
};

export type CashfreeVerificationResult =
  | { type: "success"; registration: ConferenceRegistration | null }
  | { type: "failed"; message: string; registration: ConferenceRegistration | null }
  | { type: "cancelled"; message: string; registration: ConferenceRegistration | null }
  | { type: "pending"; registration: ConferenceRegistration | null }
  | { type: "error"; message: string };

type MyRegistrationResponse = {
  success: boolean;
  message: string;
  data: ConferenceRegistration;
};

type PaymentDetails = {
  registrationId: string;
  registrationNumber?: string;
  slug?: string;
  conferenceId?: string;
  conferenceType?: ConferenceRegistration["conferenceType"];
  registrationStatus: ConferenceRegistrationStatus;
  paymentStatus: PaymentStatus;
  amount?: number;
  currency?: string;
  cashfreeOrderId?: string | null;
};

type PaymentDetailsResponse = {
  success: boolean;
  message: string;
  data: PaymentDetails;
};

export function cashfreeMode(): "sandbox" | "production" {
  const configuredMode = process.env.NEXT_PUBLIC_CASHFREE_MODE;
  if (configuredMode && configuredMode !== "sandbox" && configuredMode !== "production") {
    console.error("[Cashfree] Invalid SDK mode configuration.");
    throw new Error("Cashfree mode must be set to sandbox or production.");
  }
  return configuredMode === "production" ? "production" : "sandbox";
}

function referenceSuffix(value: string) {
  return value.slice(-4);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function apiHost() {
  try {
    return new URL(USER_API_BASE).host;
  } catch {
    return "invalid";
  }
}

export function conferenceIdFromRegistration(registration: ConferenceRegistration) {
  return typeof registration.conferenceId === "string" ? registration.conferenceId : registration.conferenceId._id;
}

export function canAccessConferenceRegistration(registration: ConferenceRegistration) {
  if (registration.registrationStatus !== "Confirmed") return false;
  if (registration.conferenceType === "Paid") return registration.paymentStatus === "Success";
  return registration.paymentStatus === "NotRequired";
}

export async function fetchMyRegistrations() {
  const registrations: ConferenceRegistration[] = [];
  let page = 1;
  let totalPages = 1;
  do {
    const query = new URLSearchParams({ page: String(page), limit: "100" });
    const response = await userApi<RegistrationListResponse>(`/conference-registrations/my?${query}`, {}, true);
    if (response?.success !== true || !Array.isArray(response.data)) {
      throw new Error(response?.message || "The registration list response was incomplete.");
    }
    registrations.push(...response.data);
    totalPages = Math.max(1, response.pagination?.totalPages || 1);
    if (!response.pagination?.hasNextPage && page >= totalPages) break;
    if (!response.pagination?.hasNextPage && page === 1 && totalPages === 1) break;
    page += 1;
  } while (page <= totalPages);
  return registrations;
}

export async function fetchMyRegistrationBySlug(slug: string) {
  const response = await userApi<MyRegistrationResponse>(
    `/conference-registrations/my/slug/${encodeURIComponent(slug)}`,
    {},
    true,
  );
  if (response?.success !== true || !response.data?._id) {
    throw new Error(response?.message || "The registration details response was incomplete.");
  }
  return response.data;
}

export async function findExistingRegistration(conferenceId: string) {
  const registrations = await fetchMyRegistrations();
  const existing = registrations.find((registration) => conferenceIdFromRegistration(registration) === conferenceId);
  if (!existing?.slug) return existing || null;
  return fetchRegistrationDetailsBySlug(existing.slug, existing);
}

async function fetchRegistrationDetailsBySlug(
  slug: string,
  fallback: ConferenceRegistration,
) {
  const [registrationResult, paymentResult] = await Promise.allSettled([
    fetchMyRegistrationBySlug(slug),
    getPaymentStatus(slug),
  ]);
  const registration = registrationResult.status === "fulfilled"
    ? registrationResult.value
    : fallback;
  const payment = paymentResult.status === "fulfilled" ? paymentResult.value.data : null;

  if (payment && payment.registrationId !== registration._id) {
    throw new Error("The payment details did not match this registration.");
  }

  return {
    ...fallback,
    ...registration,
    registrationStatus: payment?.registrationStatus || registration.registrationStatus,
    paymentStatus: payment?.paymentStatus || registration.paymentStatus,
    cashfreeOrderId: payment?.cashfreeOrderId ?? registration.cashfreeOrderId ?? fallback.cashfreeOrderId,
  } satisfies ConferenceRegistration;
}

export async function validateConferenceCoupon(conferenceId: string, couponCode: string) {
  const response = await userApi<{
    success: boolean;
    message: string;
    data?: { valid?: boolean };
  }>(
    `/conference-registrations/${encodeURIComponent(conferenceId)}/validate-coupon`,
    { method: "POST", body: JSON.stringify({ couponCode }) },
    true,
  );
  if (response?.success !== true || response.data?.valid !== true) {
    throw new Error(response?.message || "The coupon could not be validated.");
  }
  return response;
}

export async function registerFreeOrRestricted(conferenceId: string, couponCode?: string) {
  return userApi<RegistrationResponse>(
    `/conference-registrations/${encodeURIComponent(conferenceId)}/register`,
    {
      method: "POST",
      ...(couponCode ? { body: JSON.stringify({ couponCode }) } : {}),
    },
    true,
  );
}

export async function createCashfreeOrder(conferenceId: string) {
  let response: CashfreeOrderResponse;
  try {
    response = await userApi<CashfreeOrderResponse>(
      "/payments/cashfree/create-order",
      { method: "POST", body: JSON.stringify({ conferenceId }) },
      true,
    );
  } catch (cause) {
    console.error("[Cashfree] Create-order request failed.", {
      apiHost: apiHost(),
      errorType: cause instanceof Error ? cause.name : "unknown",
    });
    throw cause;
  }
  const order = response?.data;
  const validOrder =
    response?.success === true &&
    isNonEmptyString(order?.registrationId) &&
    isNonEmptyString(order?.orderId) &&
    isNonEmptyString(order?.paymentSessionId);
  console.info("[Cashfree] Create-order response received.", {
    apiHost: apiHost(),
    success: response?.success === true,
    hasRegistrationId: isNonEmptyString(order?.registrationId),
    hasOrderId: isNonEmptyString(order?.orderId),
    hasPaymentSessionId: isNonEmptyString(order?.paymentSessionId),
    orderStatus: order?.orderStatus || "unknown",
    paymentGateway: order?.paymentGateway || "unknown",
  });
  if (!validOrder) {
    console.error("[Cashfree] Create-order response was incomplete.");
    throw new Error(response?.message || "The payment service returned an incomplete Cashfree order.");
  }
  return order;
}

export async function startCashfreeCheckout(order: CashfreeOrder) {
  if (!isNonEmptyString(order.paymentSessionId) || !isNonEmptyString(order.orderId)) {
    console.error("[Cashfree] Checkout was not started because the order was incomplete.");
    throw new Error("The Cashfree order is missing its payment session.");
  }

  const mode = cashfreeMode();
  const orderIdSuffix = referenceSuffix(order.orderId);
  console.info("[Cashfree] Initializing checkout SDK.", { mode, orderIdSuffix });
  let cashfree;
  try {
    cashfree = await load({ mode });
  } catch (cause) {
    console.error("[Cashfree] Checkout SDK initialization failed.", {
      mode,
      orderIdSuffix,
      errorType: cause instanceof Error ? cause.name : "unknown",
    });
    throw cause;
  }
  if (!cashfree) {
    console.error("[Cashfree] Checkout SDK did not initialize.", { mode, orderIdSuffix });
    throw new Error("Cashfree Checkout did not initialize.");
  }
  console.info("[Cashfree] Checkout SDK initialized.", { mode, orderIdSuffix });

  let result: CashfreeCheckoutResult;
  try {
    result = await cashfree.checkout({
      paymentSessionId: order.paymentSessionId,
      redirectTarget: "_self",
    });
  } catch (cause) {
    console.error("[Cashfree] Checkout invocation failed.", {
      mode,
      orderIdSuffix,
      errorType: cause instanceof Error ? cause.name : "unknown",
    });
    throw cause;
  }
  console.info("[Cashfree] Checkout invocation returned.", {
    mode,
    orderIdSuffix,
    hasError: Boolean(result?.error),
    redirect: Boolean(result?.redirect),
    hasPaymentDetails: Boolean(result?.paymentDetails),
  });
  if (result?.error) {
    console.error("[Cashfree] Checkout returned an error.", { mode, orderIdSuffix });
    throw new Error("Cashfree could not complete checkout. Check payment status before retrying.");
  }
  return result;
}

export async function verifyCashfreeOrder(orderId: string): Promise<CashfreeVerificationResult> {
  const pendingVerification = cashfreeVerifications.get(orderId);
  if (pendingVerification) return pendingVerification;

  console.info("[Cashfree] Verification request started.", {
    orderIdSuffix: referenceSuffix(orderId),
    method: "POST",
  });
  const request = requestCashfreeOrderVerification(orderId);
  cashfreeVerifications.set(orderId, request);
  try {
    return await request;
  } catch (cause) {
    console.error("[Cashfree] Verification request failed.", {
      orderIdSuffix: referenceSuffix(orderId),
      errorType: cause instanceof Error ? cause.name : "unknown",
    });
    return {
      type: "error",
      message: cause instanceof Error ? cause.message : "Could not verify this payment.",
    };
  } finally {
    if (cashfreeVerifications.get(orderId) === request) cashfreeVerifications.delete(orderId);
  }
}

const cashfreeVerifications = new Map<string, Promise<CashfreeVerificationResult>>();

async function findRegistrationForOrder(orderId: string, registrationId?: string) {
  try {
    const registrations = await fetchMyRegistrations();
    const registration = registrations.find((item) =>
      (item.cashfreeOrderId === orderId || (registrationId && item._id === registrationId)) &&
      (!registrationId || item._id === registrationId),
    );
    if (registration?.slug) return fetchRegistrationDetailsBySlug(registration.slug, registration);
    return registration || null;
  } catch {
    return null;
  }
}

async function requestCashfreeOrderVerification(orderId: string): Promise<CashfreeVerificationResult> {
  const response = await userApi<{
    success: boolean;
    message: string;
    data?: CashfreeVerificationPayload;
  }>(
    "/payments/cashfree/verify",
    { method: "POST", body: JSON.stringify({ orderId }) },
    true,
  );
  const data = response?.data;
  if (response?.success !== true || !data || typeof data !== "object") {
    return { type: "error", message: response?.message || "Cashfree verification returned an incomplete response." };
  }
  const returnedOrderId = data.orderId || data.cashfreeOrderId;
  if (returnedOrderId && returnedOrderId !== orderId) {
    return { type: "error", message: "The payment service returned a different order." };
  }

  const registration = await findRegistrationForOrder(orderId, data._id);
  const status = data.registrationStatus;
  const payment = data.paymentStatus;
  const orderStatus = (data.orderStatus || "").toUpperCase();
  const currentRegistration = registration
    ? {
        ...registration,
        registrationStatus: status || registration.registrationStatus,
        paymentStatus: payment || registration.paymentStatus,
        cashfreeOrderId: orderId,
        amount: data.amount ?? registration.amount,
        currency: data.currency ?? registration.currency,
      } satisfies ConferenceRegistration
    : null;

  if (status === "Confirmed" && payment === "Success") {
    console.info("[Cashfree] Verification confirmed payment.", {
      orderIdSuffix: referenceSuffix(orderId),
      registrationStatus: status,
      paymentStatus: payment,
    });
    return { type: "success", registration: currentRegistration };
  }
  if (status === "Cancelled" || orderStatus === "CANCELLED" || orderStatus === "CANCELED") {
    return {
      type: "cancelled",
      message: response.message || "This Cashfree payment was cancelled.",
      registration: currentRegistration,
    };
  }
  if (status === "PaymentFailed" || payment === "Failed" || ["EXPIRED", "FAILED"].includes(orderStatus)) {
    return {
      type: "failed",
      message: response.message || "The backend confirmed that this payment failed.",
      registration: currentRegistration,
    };
  }
  if (status === "PendingPayment" || payment === "Pending" || orderStatus === "ACTIVE") {
    return { type: "pending", registration: currentRegistration };
  }
  return {
    type: "error",
    message: response.message || "The payment service did not confirm a final payment status.",
  };
}

export async function getPaymentStatus(registrationSlug: string) {
  const response = await userApi<PaymentDetailsResponse>(
    `/payments/slug/${encodeURIComponent(registrationSlug)}`,
    {},
    true,
  );
  const status = response?.data;
  if (
    response?.success !== true ||
    !status ||
    !isNonEmptyString(status.registrationId) ||
    !["PendingPayment", "Confirmed", "PaymentFailed", "Cancelled"].includes(status.registrationStatus) ||
    !["NotRequired", "Pending", "Success", "Failed"].includes(status.paymentStatus)
  ) {
    throw new Error(response?.message || "The payment details response was incomplete.");
  }
  return response;
}
