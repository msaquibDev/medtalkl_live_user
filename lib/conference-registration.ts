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
    throw new Error(
      response?.message || "The payment service returned an incomplete Cashfree order.",
    );
  }
  return order;
}

export async function startCashfreeCheckout(order: CashfreeOrder) {
  if (
    !isNonEmptyString(order.paymentSessionId) ||
    !isNonEmptyString(order.orderId)
  ) {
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
    throw new Error(
      "Cashfree could not complete checkout. Check payment status before retrying.",
    );
  }
  return result;
}
export async function verifyCashfreeOrder(orderId: string) {
  const pendingVerification = cashfreeVerifications.get(orderId);
  if (pendingVerification) return pendingVerification;

  console.info("[Cashfree] Verification request started.", {
    orderIdSuffix: referenceSuffix(orderId),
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
    throw cause;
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
      console.info("[Cashfree] Verification confirmed payment.", {
        orderIdSuffix: referenceSuffix(orderId),
        registrationStatus: registration.registrationStatus,
        paymentStatus: registration.paymentStatus,
      });
      return { type: "success" as const, registration };
    }
    if (
      registration.registrationStatus === "PaymentFailed" ||
      registration.paymentStatus === "Failed"
    ) {
      console.info("[Cashfree] Verification confirmed failure.", {
        orderIdSuffix: referenceSuffix(orderId),
        registrationStatus: registration.registrationStatus,
        paymentStatus: registration.paymentStatus,
      });
      return { type: "failed" as const, message: response.message, registration };
    }
    console.info("[Cashfree] Verification is pending.", {
      orderIdSuffix: referenceSuffix(orderId),
      registrationStatus: registration.registrationStatus,
      paymentStatus: registration.paymentStatus,
    });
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
    console.info("[Cashfree] Verification confirmed failure.", {
      orderIdSuffix: referenceSuffix(orderId),
      registrationStatus: data.registrationStatus,
      paymentStatus: data.paymentStatus,
    });
    return { type: "failed" as const, message: response.message };
  }
  console.info("[Cashfree] Verification is pending.", {
    orderIdSuffix: referenceSuffix(orderId),
    registrationStatus: data.registrationStatus,
    paymentStatus: data.paymentStatus,
  });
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
