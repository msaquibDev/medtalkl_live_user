export type ConferencePaymentRegistration = {
  conferenceType: "Paid" | "Free" | "Restricted";
  registrationStatus:
    | "PendingPayment"
    | "Confirmed"
    | "PaymentFailed"
    | "Cancelled";
  paymentStatus: "NotRequired" | "Pending" | "Success" | "Failed";
};

export type ConferenceRegistrationPaymentState =
  | "unregistered"
  | "pending"
  | "confirmed"
  | "failed"
  | "cancelled";

export type ConferenceListingRegistrationState =
  | "registered"
  | "open"
  | "pending"
  | "failed"
  | "unavailable";

export type CashfreeVerificationOutcome =
  | "confirmed"
  | "pending"
  | "failed"
  | "cancelled"
  | "unknown";

export type CashfreeVerificationFields = {
  orderStatus?: string;
  registrationStatus?: ConferencePaymentRegistration["registrationStatus"];
  paymentStatus?: ConferencePaymentRegistration["paymentStatus"];
};

export function isConferenceRegistrationConfirmed(
  registration: ConferencePaymentRegistration | null | undefined,
) {
  return Boolean(
    registration?.registrationStatus === "Confirmed" &&
      (registration.paymentStatus === "Success" ||
        registration.paymentStatus === "NotRequired"),
  );
}

export function conferenceRegistrationPaymentState(
  registration: ConferencePaymentRegistration | null | undefined,
): ConferenceRegistrationPaymentState {
  if (!registration) return "unregistered";
  if (isConferenceRegistrationConfirmed(registration)) return "confirmed";
  if (
    registration.registrationStatus === "PaymentFailed" ||
    registration.paymentStatus === "Failed"
  ) {
    return "failed";
  }
  if (registration.registrationStatus === "Cancelled") return "cancelled";
  if (
    registration.registrationStatus === "PendingPayment" ||
    registration.paymentStatus === "Pending"
  ) {
    return "pending";
  }
  return "unregistered";
}

export function conferenceListingRegistrationState(
  registration: ConferencePaymentRegistration | null | undefined,
  registrationOpen: boolean,
): ConferenceListingRegistrationState {
  if (!registration) return registrationOpen ? "open" : "unavailable";
  const state = conferenceRegistrationPaymentState(registration);
  if (state === "confirmed") return "registered";
  if (state === "pending") return "pending";
  if (state === "failed") return "failed";
  return "unavailable";
}

export function cashfreeVerificationOutcome(
  fields: CashfreeVerificationFields,
  currentRegistration: ConferencePaymentRegistration | null,
): CashfreeVerificationOutcome {
  if (
    isConferenceRegistrationConfirmed(currentRegistration) ||
    (fields.registrationStatus === "Confirmed" &&
      fields.paymentStatus === "Success")
  ) {
    return "confirmed";
  }
  if (
    currentRegistration?.registrationStatus === "Cancelled" ||
    fields.registrationStatus === "Cancelled"
  ) {
    return "cancelled";
  }
  if (
    currentRegistration?.registrationStatus === "PaymentFailed" ||
    fields.registrationStatus === "PaymentFailed" ||
    fields.paymentStatus === "Failed"
  ) {
    return "failed";
  }
  if (
    currentRegistration?.registrationStatus === "PendingPayment" ||
    fields.registrationStatus === "PendingPayment" ||
    fields.paymentStatus === "Pending" ||
    fields.orderStatus?.toUpperCase() === "ACTIVE"
  ) {
    return "pending";
  }
  return "unknown";
}

export function mergeConferenceRegistrationState<T extends ConferencePaymentRegistration>(
  current: T,
  incoming: Partial<T>,
): T {
  const merged = { ...current, ...incoming };
  if (!isConferenceRegistrationConfirmed(current)) return merged as T;
  return {
    ...merged,
    registrationStatus: current.registrationStatus,
    paymentStatus: current.paymentStatus,
  } as T;
}

export function canAccessConferenceRegistration(
  registration: ConferencePaymentRegistration,
) {
  if (registration.registrationStatus !== "Confirmed") return false;
  if (registration.conferenceType === "Paid") {
    return (
      registration.paymentStatus === "Success" ||
      registration.paymentStatus === "NotRequired"
    );
  }
  return registration.paymentStatus === "NotRequired";
}
