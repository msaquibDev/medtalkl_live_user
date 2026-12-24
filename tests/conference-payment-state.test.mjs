import assert from "node:assert/strict";
import test from "node:test";
import {
  cashfreeVerificationOutcome,
  canAccessConferenceRegistration,
  conferenceListingRegistrationState,
  conferenceRegistrationPaymentState,
  isConferenceRegistrationConfirmed,
  mergeConferenceRegistrationState,
} from "../lib/conference-payment-state.ts";
import { deduplicateInFlightRequest } from "../lib/in-flight-request.ts";

const registration = (overrides = {}) => ({
  conferenceType: "Paid",
  registrationStatus: "PendingPayment",
  paymentStatus: "Pending",
  cashfreeOrderId: "order_123",
  ...overrides,
});

test("an absent registration is not registered", () => {
  assert.equal(conferenceRegistrationPaymentState(null), "unregistered");
});

test("a pending Cashfree registration stays pending and retryable", () => {
  assert.equal(conferenceRegistrationPaymentState(registration()), "pending");
});

test("a paid confirmed registration is successful and accessible", () => {
  const current = registration({
    registrationStatus: "Confirmed",
    paymentStatus: "Success",
  });
  assert.equal(conferenceRegistrationPaymentState(current), "confirmed");
  assert.equal(canAccessConferenceRegistration(current), true);
});

test("a confirmed Paid coupon registration needs no payment and is accessible", () => {
  const current = registration({
    registrationStatus: "Confirmed",
    paymentStatus: "NotRequired",
    couponCode: "ASSIGNED-2026",
  });
  assert.equal(isConferenceRegistrationConfirmed(current), true);
  assert.equal(conferenceRegistrationPaymentState(current), "confirmed");
  assert.equal(canAccessConferenceRegistration(current), true);
  assert.equal(conferenceListingRegistrationState(current, false), "registered");
});

test("conference listing distinguishes open, pending, failed, and unavailable registrations", () => {
  assert.equal(conferenceListingRegistrationState(null, true), "open");
  assert.equal(conferenceListingRegistrationState(null, false), "unavailable");
  assert.equal(conferenceListingRegistrationState(registration(), true), "pending");
  assert.equal(
    conferenceListingRegistrationState(
      registration({ registrationStatus: "PaymentFailed", paymentStatus: "Failed" }),
      true,
    ),
    "failed",
  );
  assert.equal(
    conferenceListingRegistrationState(
      registration({ registrationStatus: "Cancelled", paymentStatus: "Pending" }),
      true,
    ),
    "unavailable",
  );
});

test("pending becomes confirmed after authoritative success", () => {
  const merged = mergeConferenceRegistrationState(registration(), {
    registrationStatus: "Confirmed",
    paymentStatus: "Success",
  });
  assert.equal(conferenceRegistrationPaymentState(merged), "confirmed");
});

test("a later failed or abandoned result cannot downgrade confirmed payment", () => {
  const confirmed = registration({
    registrationStatus: "Confirmed",
    paymentStatus: "Success",
  });
  const afterFailure = mergeConferenceRegistrationState(confirmed, {
    registrationStatus: "PaymentFailed",
    paymentStatus: "Failed",
  });
  const afterAbandon = mergeConferenceRegistrationState(afterFailure, {
    registrationStatus: "PendingPayment",
    paymentStatus: "Pending",
  });
  assert.equal(conferenceRegistrationPaymentState(afterAbandon), "confirmed");
  assert.equal(afterAbandon.paymentStatus, "Success");
});

test("failed and cancelled registrations remain distinct retry states", () => {
  assert.equal(
    conferenceRegistrationPaymentState(
      registration({ registrationStatus: "PaymentFailed", paymentStatus: "Failed" }),
    ),
    "failed",
  );
  assert.equal(
    conferenceRegistrationPaymentState(
      registration({ registrationStatus: "Cancelled", paymentStatus: "Pending" }),
    ),
    "cancelled",
  );
});

test("an expired or failed order label alone does not fail a pending registration", () => {
  assert.equal(
    cashfreeVerificationOutcome(
      { orderStatus: "EXPIRED" },
      registration(),
    ),
    "pending",
  );
  assert.equal(
    cashfreeVerificationOutcome({ orderStatus: "FAILED" }, null),
    "unknown",
  );
});

test("only a backend payment failure or failed registration becomes failed", () => {
  assert.equal(
    cashfreeVerificationOutcome({ paymentStatus: "Failed" }, registration()),
    "failed",
  );
  assert.equal(
    cashfreeVerificationOutcome(
      { registrationStatus: "PaymentFailed" },
      null,
    ),
    "failed",
  );
});

test("concurrent create or verify requests for the same key share one request", async () => {
  const requests = new Map();
  let createCount = 0;
  let finishRequest;
  const create = () => {
    createCount += 1;
    return new Promise((resolve) => {
      finishRequest = resolve;
    });
  };

  const first = deduplicateInFlightRequest(requests, "order_123", create);
  const second = deduplicateInFlightRequest(requests, "order_123", create);
  await Promise.resolve();
  assert.equal(createCount, 1);
  finishRequest("shared result");
  assert.equal(await first, "shared result");
  assert.equal(await second, "shared result");
  assert.equal(requests.size, 0);
});
