"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  LoaderCircle,
  RotateCcw,
  XCircle,
} from "lucide-react";
import { load } from "@cashfreepayments/cashfree-js";
import { MemberPageFrame, useMemberSession } from "@/components/MemberComponents";
import {
  conferenceIdFromRegistration,
  createCashfreeOrder,
  fetchMyRegistrations,
  getPaymentStatus,
  verifyCashfreeOrder,
  type ConferenceRegistration,
} from "@/lib/conference-registration";
import { currentUser, getAccessToken } from "@/lib/user-auth";

type ResultPage = "return" | "success" | "pending" | "failed";
type ResultState = "processing" | "success" | "pending" | "failed" | "error";

const ORDER_KEY = "medtalk-cashfree-order";
const REGISTRATION_KEY = "medtalk-cashfree-registration";
const CONFERENCE_KEY = "medtalk-cashfree-conference";

function relatedId(
  registration: ConferenceRegistration | null,
  fallback: string | null,
) {
  return registration
    ? conferenceIdFromRegistration(registration)
    : fallback ||
        (typeof window !== "undefined"
          ? sessionStorage.getItem(CONFERENCE_KEY)
          : null);
}

export function PaymentResultPage({ page }: { page: ResultPage }) {
  const router = useRouter();
  const search = useSearchParams();
  const { member, ready } = useMemberSession(false);
  const [state, setState] = useState<ResultState>("processing");
  const [registration, setRegistration] =
    useState<ConferenceRegistration | null>(null);
  const [message, setMessage] = useState("");
  const [checking, setChecking] = useState(0);
  const [retrying, setRetrying] = useState(false);

  const queryOrderId =
    search.get("order_id") || search.get("orderId") || "";
  const queryRegistrationId = search.get("registrationId") || "";
  const queryConferenceId = search.get("conferenceId") || "";

  useEffect(() => {
    if (!ready || !member) return;
    const orderId =
      page === "return"
        ? queryOrderId
        : queryOrderId || sessionStorage.getItem(ORDER_KEY) || "";
    const registrationId =
      queryRegistrationId || sessionStorage.getItem(REGISTRATION_KEY) || "";
    if (!orderId) {
      queueMicrotask(() => {
        setState("error");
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
      if (verified.type === "success") {
        const conferenceId = conferenceIdFromRegistration(verified.registration);
        setRegistration(verified.registration);
        sessionStorage.setItem(ORDER_KEY, orderId);
        sessionStorage.setItem(REGISTRATION_KEY, verified.registration._id);
        sessionStorage.setItem(CONFERENCE_KEY, conferenceId);
        window.dispatchEvent(new Event("medtalk:learning-updated"));
        setState("success");
        if (page !== "success" && page !== "return") {
          router.replace(
            `/payment/success?order_id=${encodeURIComponent(orderId)}&registrationId=${encodeURIComponent(verified.registration._id)}&conferenceId=${encodeURIComponent(conferenceId)}`,
          );
        }
        return;
      }

      if (verified.type === "failed") {
        if (verified.registration) {
          setRegistration(verified.registration);
          const conferenceId = conferenceIdFromRegistration(verified.registration);
          sessionStorage.setItem(REGISTRATION_KEY, verified.registration._id);
          sessionStorage.setItem(CONFERENCE_KEY, conferenceId);
        }
        setState("failed");
        setMessage(verified.message || "Cashfree confirmed that this payment failed.");
        if (page !== "failed" && page !== "return") {
          const regId = verified.registration?._id || registrationId;
          const conferenceId = relatedId(verified.registration || null, queryConferenceId);
          router.replace(resultHref("failed", orderId, regId, conferenceId));
        }
        return;
      }

      if (verified.type === "pending") {
        let regId = registrationId || sessionStorage.getItem(REGISTRATION_KEY) || "";
        if (verified.registration) {
          setRegistration(verified.registration);
          regId = verified.registration._id;
          sessionStorage.setItem(REGISTRATION_KEY, regId);
          sessionStorage.setItem(
            CONFERENCE_KEY,
            conferenceIdFromRegistration(verified.registration),
          );
        }
        if (!regId) {
          const existing = (await fetchMyRegistrations()).find(
            (item) => item.cashfreeOrderId === orderId,
          );
          if (existing) {
            setRegistration(existing);
            regId = existing._id;
            sessionStorage.setItem(REGISTRATION_KEY, regId);
            sessionStorage.setItem(
              CONFERENCE_KEY,
              conferenceIdFromRegistration(existing),
            );
          }
        }
        let statusLookupFailed = false;
        if (regId) {
          try {
            const payment = await getPaymentStatus(regId);
            if (!active) return;
            if (
              payment.data.registrationStatus === "Confirmed" &&
              payment.data.paymentStatus === "Success"
            ) {
              setState("success");
              if (page !== "success" && page !== "return") {
                router.replace(
                  resultHref(
                    "success",
                    orderId,
                    regId,
                    payment.data.conferenceId || queryConferenceId,
                  ),
                );
              }
              return;
            }
            if (
              payment.data.registrationStatus === "PaymentFailed" ||
              payment.data.paymentStatus === "Failed"
            ) {
              setState("failed");
              if (page !== "failed" && page !== "return") {
                router.replace(
                  resultHref("failed", orderId, regId, payment.data.conferenceId || queryConferenceId),
                );
              }
              return;
            }
          } catch {
            if (!active) return;
            statusLookupFailed = true;
          }
        }
        setState("pending");
        setMessage(
          statusLookupFailed
            ? "Cashfree has not confirmed payment yet, and the registration status could not be refreshed. You can check again shortly."
            : "Cashfree has not confirmed payment yet. You can check again shortly.",
        );
        if (page !== "pending" && page !== "return") {
          router.replace(resultHref("pending", orderId, regId, queryConferenceId));
        }
      }
    }

    checkPayment().catch((cause: unknown) => {
      if (!active) return;
      setState("error");
      setMessage(
        cause instanceof Error
          ? cause.message
          : "Could not verify this payment. Please try again.",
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
    queryOrderId,
    ready,
    queryRegistrationId,
    router,
  ]);

  async function retryPayment() {
    const conferenceId = relatedId(registration, queryConferenceId);
    if (!conferenceId || retrying) {
      setMessage("The conference details for this payment are unavailable. Open the conference page to retry.");
      return;
    }
    setRetrying(true);
    setMessage("");
    try {
      await currentUser();
      if (!getAccessToken()) {
        throw new Error("Your session expired. Sign in again before retrying.");
      }
      const order = await createCashfreeOrder(conferenceId);
      sessionStorage.setItem(ORDER_KEY, order.orderId);
      sessionStorage.setItem(REGISTRATION_KEY, order.registrationId);
      sessionStorage.setItem(CONFERENCE_KEY, conferenceId);
      const cashfree = await load({
        mode:
          process.env.NEXT_PUBLIC_CASHFREE_MODE === "production"
            ? "production"
            : "sandbox",
      });
      if (!cashfree) throw new Error("Cashfree Checkout did not initialize.");
      await cashfree.checkout({
        paymentSessionId: order.paymentSessionId,
        redirectTarget: "_self",
      });
    } catch (cause) {
      setMessage(
        cause instanceof Error ? cause.message : "Could not start payment retry.",
      );
    } finally {
      setRetrying(false);
    }
  }

  const conferenceId = relatedId(registration, queryConferenceId);
  const title =
    state === "success"
      ? "Payment successful"
      : state === "failed"
        ? "Payment failed"
        : state === "pending"
          ? "Payment pending"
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
        ) : state === "failed" ? (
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
                : state === "pending"
                  ? "Your registration remains locked until Cashfree confirms payment."
                  : state === "error"
                    ? "We could not confirm the payment status. This does not mean payment succeeded."
                    : "Please keep this page open while we verify your order.")}
        </p>
        <div className="payment-result-actions">
          {state === "success" ? (
            <>
              <Link className="button button-primary" href="/member/learning">
                My Learning <ArrowRight size={16} />
              </Link>
              {conferenceId && (
                <Link
                  className="button button-outline"
                  href={`/member/conferences/${encodeURIComponent(conferenceId)}`}
                >
                  Conference Details <ArrowRight size={16} />
                </Link>
              )}
            </>
          ) : state === "failed" ? (
            <>
              <button
                className="button button-primary"
                type="button"
                onClick={retryPayment}
                disabled={retrying}
              >
                {retrying ? "Starting checkout..." : "Retry Payment"} <RotateCcw size={16} />
              </button>
              {conferenceId && (
                <Link
                  className="button button-outline"
                  href={`/member/conferences/${encodeURIComponent(conferenceId)}`}
                >
                  Conference Details <ArrowRight size={16} />
                </Link>
              )}
            </>
          ) : state === "pending" || state === "error" ? (
            <>
              <button
                className="button button-primary"
                type="button"
                onClick={() => setChecking((value) => value + 1)}
              >
                Check payment status <RotateCcw size={16} />
              </button>
              {conferenceId && (
                <Link
                  className="button button-outline"
                  href={`/member/conferences/${encodeURIComponent(conferenceId)}`}
                >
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
) {
  const params = new URLSearchParams({ order_id: orderId });
  if (registrationId) params.set("registrationId", registrationId);
  if (conferenceId) params.set("conferenceId", conferenceId);
  return `/payment/${page}?${params.toString()}`;
}
