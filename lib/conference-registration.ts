import {
  load,
  type CashfreeCheckoutResult,
} from "@cashfreepayments/cashfree-js";
import { userApi, USER_API_BASE } from "@/lib/user-auth";
import { deduplicateInFlightRequest } from "@/lib/in-flight-request";
import {
  cashfreeVerificationOutcome,
  conferenceRegistrationPaymentState,
  isConferenceRegistrationConfirmed,
  mergeConferenceRegistrationState,
} from "@/lib/conference-payment-state";

export {
  canAccessConferenceRegistration,
  conferenceListingRegistrationState,
  conferenceRegistrationPaymentState,
  isConferenceRegistrationConfirmed,
} from "@/lib/conference-payment-state";
export type {
  ConferenceListingRegistrationState,
  ConferenceRegistrationPaymentState,
} from "@/lib/conference-payment-state";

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
  couponCode?: string | null;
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

const CONFERENCE_PAYMENT_REQUEST_TIMEOUT_MS = 20_000;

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

export async function fetchMyRegistrations() {
  const registrations: ConferenceRegistration[] = [];
  let page = 1;
  let totalPages = 1;
  do {
    const query = new URLSearchParams({ page: String(page), limit: "100" });
    const response = await userApi<RegistrationListResponse>(
      `/conference-registrations/my?${query}`,
      { signal: AbortSignal.timeout(CONFERENCE_PAYMENT_REQUEST_TIMEOUT_MS) },
      true,
    );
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
    { signal: AbortSignal.timeout(CONFERENCE_PAYMENT_REQUEST_TIMEOUT_MS) },
    true,
  );
  if (response?.success !== true || !response.data?._id) {
    throw new Error(response?.message || "The registration details response was incomplete.");
  }
  return response.data;
}

export async function findExistingRegistration(conferenceId: string) {
  const registrations = await fetchMyRegistrations();
  const matches = registrations.filter(
    (registration) => conferenceIdFromRegistration(registration) === conferenceId,
  );
  const existing = matches.find(isConferenceRegistrationConfirmed) || matches[0];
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

  const base = mergeConferenceRegistrationState(fallback, registration);
  return mergeConferenceRegistrationState(
    base,
    {
      registrationStatus: payment?.registrationStatus,
      paymentStatus: payment?.paymentStatus,
      amount: payment?.amount,
      currency: payment?.currency,
      cashfreeOrderId:
        payment?.cashfreeOrderId ??
        registration.cashfreeOrderId ??
        fallback.cashfreeOrderId,
    },
  );
}

export async function validateConferenceCoupon(conferenceId: string, couponCode: string) {
  const response = await userApi<{
    success: boolean;
    message: string;
    data?: { valid?: boolean };
  }>(
    `/conference-registrations/${encodeURIComponent(conferenceId)}/validate-coupon`,
    {
      method: "POST",
      body: JSON.stringify({ couponCode }),
      signal: AbortSignal.timeout(CONFERENCE_PAYMENT_REQUEST_TIMEOUT_MS),
    },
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
      signal: AbortSignal.timeout(CONFERENCE_PAYMENT_REQUEST_TIMEOUT_MS),
    },
    true,
  );
}

const cashfreeOrderRequests = new Map<string, Promise<CashfreeOrder>>();

export function createCashfreeOrder(conferenceId: string) {
  return deduplicateInFlightRequest(
    cashfreeOrderRequests,
    conferenceId,
    () => requestCashfreeOrderCreation(conferenceId),
  );
}

async function requestCashfreeOrderCreation(conferenceId: string) {
  let response: CashfreeOrderResponse;
  try {
    response = await userApi<CashfreeOrderResponse>(
      "/payments/cashfree/create-order",
      {
        method: "POST",
        body: JSON.stringify({ conferenceId }),
        signal: AbortSignal.timeout(CONFERENCE_PAYMENT_REQUEST_TIMEOUT_MS),
      },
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

export function verifyCashfreeOrder(orderId: string): Promise<CashfreeVerificationResult> {
  const pendingVerification = cashfreeVerifications.get(orderId);
  if (pendingVerification) return pendingVerification;

  console.info("[Cashfree] Verification request started.", {
    orderIdSuffix: referenceSuffix(orderId),
    method: "POST",
  });
  return deduplicateInFlightRequest(cashfreeVerifications, orderId, async () => {
    try {
      return await requestCashfreeOrderVerification(orderId);
    } catch (cause) {
      console.error("[Cashfree] Verification request failed.", {
        orderIdSuffix: referenceSuffix(orderId),
        errorType: cause instanceof Error ? cause.name : "unknown",
      });
      const registrationResult = verificationResultFromRegistration(
        await findRegistrationForOrder(orderId),
      );
      if (registrationResult) return registrationResult;
      return {
        type: "error",
        message: cause instanceof Error ? cause.message : "Could not verify this payment.",
      };
    }
  });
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

function verificationResultFromRegistration(
  registration: ConferenceRegistration | null,
): CashfreeVerificationResult | null {
  const state = conferenceRegistrationPaymentState(registration);
  if (state === "confirmed") return { type: "success", registration };
  if (state === "pending") return { type: "pending", registration };
  if (state === "failed") {
    return {
      type: "failed",
      message: "The latest registration details show that payment failed.",
      registration,
    };
  }
  if (state === "cancelled") {
    return {
      type: "cancelled",
      message: "The latest registration details show that this registration was cancelled.",
      registration,
    };
  }
  return null;
}

async function requestCashfreeOrderVerification(orderId: string): Promise<CashfreeVerificationResult> {
  const response = await userApi<{
    success: boolean;
    message: string;
    data?: CashfreeVerificationPayload;
  }>(
    "/payments/cashfree/verify",
    {
      method: "POST",
      body: JSON.stringify({ orderId }),
      signal: AbortSignal.timeout(CONFERENCE_PAYMENT_REQUEST_TIMEOUT_MS),
    },
    true,
  );
  const data = response?.data;
  if (response?.success !== true || !data || typeof data !== "object") {
    const registrationResult = verificationResultFromRegistration(
      await findRegistrationForOrder(orderId),
    );
    if (registrationResult) return registrationResult;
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
    ? mergeConferenceRegistrationState(registration, {
        registrationStatus: status,
        paymentStatus: payment,
        cashfreeOrderId: orderId,
        amount: data.amount ?? registration.amount,
        currency: data.currency ?? registration.currency,
      })
    : null;
  const outcome = cashfreeVerificationOutcome(
    { orderStatus, registrationStatus: status, paymentStatus: payment },
    currentRegistration,
  );

  if (outcome === "confirmed") {
    console.info("[Cashfree] Verification confirmed payment.", {
      orderIdSuffix: referenceSuffix(orderId),
      registrationStatus: status,
      paymentStatus: payment,
    });
    return { type: "success", registration: currentRegistration };
  }
  if (outcome === "cancelled") {
    return {
      type: "cancelled",
      message: response.message || "This Cashfree payment was cancelled.",
      registration: currentRegistration,
    };
  }
  if (outcome === "failed") {
    return {
      type: "failed",
      message: response.message || "The backend confirmed that this payment failed.",
      registration: currentRegistration,
    };
  }
  if (outcome === "pending") {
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
    { signal: AbortSignal.timeout(CONFERENCE_PAYMENT_REQUEST_TIMEOUT_MS) },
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
