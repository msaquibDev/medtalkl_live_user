"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  LoaderCircle,
  RotateCcw,
  XCircle,
} from "lucide-react";
import { MemberPageFrame, useMemberSession } from "@/components/MemberComponents";
import {
  conferenceIdFromRegistration,
  createCashfreeOrder,
  startCashfreeCheckout,
  verifyCashfreeOrder,
  type ConferenceRegistration,
} from "@/lib/conference-registration";
import { currentUser, getAccessToken } from "@/lib/user-auth";
import { notifyError } from "@/lib/notifications";

type ResultPage = "return" | "success" | "pending" | "failed";
type ResultState =
  | "processing"
  | "success"
  | "pending"
  | "failed"
  | "cancelled"
  | "missing"
  | "error";

const ORDER_KEY = "medtalk-cashfree-order";
const REGISTRATION_KEY = "medtalk-cashfree-registration";
const CONFERENCE_KEY = "medtalk-cashfree-conference";
const CONFERENCE_SLUG_KEY = "medtalk-cashfree-conference-slug";

function clearStoredCashfreeOrder(expectedOrderId: string) {
  if (sessionStorage.getItem(ORDER_KEY) !== expectedOrderId) return;
  sessionStorage.removeItem(ORDER_KEY);
  sessionStorage.removeItem(REGISTRATION_KEY);
  sessionStorage.removeItem(CONFERENCE_KEY);
  sessionStorage.removeItem(CONFERENCE_SLUG_KEY);
}

function relatedId(
  registration: ConferenceRegistration | null,
  fallback: string | null,
) {
  return registration
    ? conferenceIdFromRegistration(registration)
    : fallback || (typeof window !== "undefined" ? sessionStorage.getItem(CONFERENCE_KEY) : null);
}

function relatedSlug(
  registration: ConferenceRegistration | null,
  fallback: string | null,
) {
  if (registration && typeof registration.conferenceId === "object" && registration.conferenceId.slug) {
    return registration.conferenceId.slug;
  }
  return fallback || (typeof window !== "undefined" ? sessionStorage.getItem(CONFERENCE_SLUG_KEY) : null);
}

export function PaymentResultPage({ page }: { page: ResultPage }) {
  const router = useRouter();
  const search = useSearchParams();
  const { member, ready } = useMemberSession(false);
  const [state, setState] = useState<ResultState>("processing");
  const [registration, setRegistration] = useState<ConferenceRegistration | null>(null);
  const [message, setMessage] = useState("");
  const [resolvedConferenceId, setResolvedConferenceId] = useState("");
  const [resolvedConferenceSlug, setResolvedConferenceSlug] = useState("");
  const [checking, setChecking] = useState(0);
  const [retrying, setRetrying] = useState(false);
  const retryLock = useRef(false);

  const queryOrderId = search.get("order_id") || search.get("orderId") || "";
  const queryRegistrationId = search.get("registrationId") || "";
  const queryConferenceId = search.get("conferenceId") || "";
  const queryConferenceSlug = search.get("conferenceSlug") || "";

  useEffect(() => {
    if (!ready || !member) return;
    const orderId = page === "return"
      ? queryOrderId
      : queryOrderId || sessionStorage.getItem(ORDER_KEY) || "";
    const registrationId = queryRegistrationId || sessionStorage.getItem(REGISTRATION_KEY) || "";
    if (!orderId) {
      queueMicrotask(() => {
        setState("missing");
        setMessage("The payment order could not be identified. Open the conference and check its registration status.");
      });
      return;
    }

    let active = true;
    queueMicrotask(() => {
      if (active) {
        setState("processing");
        setMessage("");
      }
    });

    async function checkPayment() {
      await currentUser();
      const verified = await verifyCashfreeOrder(orderId);
      if (!active) return;

      const verifiedRegistration = verified.type === "error" ? null : verified.registration;
      const resolvedRegistrationId = verifiedRegistration?._id || registrationId;
      const conferenceId = verifiedRegistration
        ? conferenceIdFromRegistration(verifiedRegistration)
        : queryConferenceId || sessionStorage.getItem(CONFERENCE_KEY) || "";
      const conferenceSlug = relatedSlug(verifiedRegistration, queryConferenceSlug);
      setRegistration(verifiedRegistration);
      setResolvedConferenceId(conferenceId);
      setResolvedConferenceSlug(conferenceSlug || "");

      if (verified.type === "success") {
        clearStoredCashfreeOrder(orderId);
        window.dispatchEvent(new Event("medtalk:learning-updated"));
        setState("success");
        if (page !== "success" && page !== "return") {
          router.replace(resultHref("success", orderId, resolvedRegistrationId, conferenceId, conferenceSlug));
        }
        return;
      }

      if (verified.type === "failed") {
        clearStoredCashfreeOrder(orderId);
        setState("failed");
        setMessage(verified.message);
        if (page !== "failed" && page !== "return") {
          router.replace(resultHref("failed", orderId, resolvedRegistrationId, conferenceId, conferenceSlug));
        }
        return;
      }

      if (verified.type === "cancelled") {
        clearStoredCashfreeOrder(orderId);
        setState("cancelled");
        setMessage(verified.message);
        if (page !== "failed" && page !== "return") {
          router.replace(resultHref("failed", orderId, resolvedRegistrationId, conferenceId, conferenceSlug));
        }
        return;
      }

      if (verified.type === "error") {
        setState("error");
        setMessage(verified.message);
        return;
      }

      setState("pending");
      sessionStorage.setItem(ORDER_KEY, orderId);
      if (resolvedRegistrationId) sessionStorage.setItem(REGISTRATION_KEY, resolvedRegistrationId);
      if (conferenceId) sessionStorage.setItem(CONFERENCE_KEY, conferenceId);
      if (conferenceSlug) sessionStorage.setItem(CONFERENCE_SLUG_KEY, conferenceSlug);
      setMessage("Cashfree has not confirmed payment yet. You can check again shortly.");
      if (page !== "pending" && page !== "return") {
        router.replace(resultHref("pending", orderId, resolvedRegistrationId, conferenceId, conferenceSlug));
      }
    }

    checkPayment().catch((cause: unknown) => {
      if (!active) return;
      setState("error");
      setMessage(
        cause instanceof Error
          ? `Could not retrieve payment status: ${cause.message}. This does not mean payment failed or succeeded.`
          : "Could not retrieve payment status. This does not mean payment failed or succeeded.",
      );
    });

    return () => {
      active = false;
    };
  }, [
    checking,
    member,
    page,
    queryConferenceId,
    queryConferenceSlug,
    queryOrderId,
    queryRegistrationId,
    ready,
    router,
  ]);

  async function retryPayment() {
    const conferenceId = relatedId(registration, queryConferenceId || resolvedConferenceId);
    if (!conferenceId) {
      notifyError(
        "The conference details for this payment are unavailable. Open the conference page to retry.",
      );
      return;
    }
    if (retrying || retryLock.current) return;
    retryLock.current = true;
    setRetrying(true);
    setMessage("");
    let orderCreated = false;
    try {
      await currentUser();
      if (!getAccessToken()) throw new Error("Your session expired. Sign in again before retrying.");
      const order = await createCashfreeOrder(conferenceId);
      orderCreated = true;
      const conferenceSlug = relatedSlug(registration, queryConferenceSlug || resolvedConferenceSlug);
      sessionStorage.setItem(ORDER_KEY, order.orderId);
      sessionStorage.setItem(REGISTRATION_KEY, order.registrationId);
      sessionStorage.setItem(CONFERENCE_KEY, conferenceId);
      if (conferenceSlug) sessionStorage.setItem(CONFERENCE_SLUG_KEY, conferenceSlug);
      const checkout = await startCashfreeCheckout(order);
      if (!checkout?.redirect) setChecking((value) => value + 1);
    } catch (cause) {
      notifyError(cause);
      setMessage("");
      if (orderCreated) setState("error");
    } finally {
      retryLock.current = false;
      setRetrying(false);
    }
  }

  const conferenceSlug = relatedSlug(registration, queryConferenceSlug || resolvedConferenceSlug);

  const title = state === "success"
    ? "Payment successful"
    : state === "failed"
      ? "Payment failed"
      : state === "cancelled"
        ? "Payment cancelled"
        : state === "pending"
          ? "Payment pending"
          : state === "missing"
            ? "Payment registration not found"
            : state === "error"
              ? "Payment status unavailable"
              : "Verifying payment";

  return (
    <MemberPageFrame
      title={title}
      intro="Payment status is confirmed by MedTalk's payment service."
      active="learning"
    >
      <section className={`payment-result-card payment-result-${state}`} aria-live="polite">
        {state === "success" ? (
          <CheckCircle2 size={42} aria-hidden="true" />
        ) : state === "failed" || state === "cancelled" ? (
          <XCircle size={42} aria-hidden="true" />
        ) : state === "pending" ? (
          <Clock3 size={42} aria-hidden="true" />
        ) : (
          <LoaderCircle className={state === "processing" ? "payment-spin" : ""} size={42} aria-hidden="true" />
        )}
        <h2>{title}</h2>
        <p>
          {message ||
            (state === "success"
              ? "Your registration is confirmed and the conference is available in My Learning."
              : state === "failed"
                ? "Your registration has not been confirmed. You can retry payment using the existing registration."
                : state === "cancelled"
                  ? "The checkout was cancelled. Confirm its current status before retrying."
                  : state === "pending"
                    ? "Your registration remains locked until Cashfree confirms payment."
                    : state === "missing"
                      ? "We could not match this order to your registration. No payment result has been assumed."
                      : state === "error"
                        ? "We could not confirm the payment status. This does not mean payment failed or succeeded."
                        : "Please keep this page open while we verify your order.")}
        </p>
        <div className="payment-result-actions">
          {state === "success" ? (
            <>
              <Link className="button button-primary" href="/member/learning">
                My Learning <ArrowRight size={16} />
              </Link>
              {conferenceSlug && (
                <Link className="button button-outline" href={`/member/conferences/${encodeURIComponent(conferenceSlug)}`}>
                  Conference Details <ArrowRight size={16} />
                </Link>
              )}
            </>
          ) : state === "failed" || state === "cancelled" ? (
            <>
              <button className="button button-primary" type="button" onClick={retryPayment} disabled={retrying}>
                {retrying ? "Starting checkout..." : "Retry Payment"} <RotateCcw size={16} />
              </button>
              {conferenceSlug && (
                <Link className="button button-outline" href={`/member/conferences/${encodeURIComponent(conferenceSlug)}`}>
                  Conference Details <ArrowRight size={16} />
                </Link>
              )}
            </>
          ) : state === "pending" || state === "error" || state === "missing" ? (
            <>
              <button className="button button-primary" type="button" onClick={() => setChecking((value) => value + 1)}>
                Check payment status <RotateCcw size={16} />
              </button>
              {conferenceSlug && (
                <Link className="button button-outline" href={`/member/conferences/${encodeURIComponent(conferenceSlug)}`}>
                  Conference Details <ArrowRight size={16} />
                </Link>
              )}
            </>
          ) : null}
        </div>
      </section>
    </MemberPageFrame>
  );
}

function resultHref(
  page: ResultPage,
  orderId: string,
  registrationId: string,
  conferenceId: string | null,
  conferenceSlug: string | null,
) {
  const params = new URLSearchParams({ order_id: orderId });
  if (registrationId) params.set("registrationId", registrationId);
  if (conferenceId) params.set("conferenceId", conferenceId);
  if (conferenceSlug) params.set("conferenceSlug", conferenceSlug);
  return `/payment/${page}?${params.toString()}`;
}
