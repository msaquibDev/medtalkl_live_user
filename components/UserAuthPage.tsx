"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { FormDropdown } from "@/components/FormDropdown";
import { CountryCodeField } from "@/components/CountryCodeField";
import { SiteLayout } from "@/components/MemberSiteLayout";
import { MEMBER_SESSION_KEY } from "@/components/MemberSession";
import {
  currentUser,
  memberFromUser,
  saveAccessToken,
  tokenFrom,
  userApi,
  type AuthResult,
} from "@/lib/user-auth";
import { notifyError, notifySuccess, notifyWarning } from "@/lib/notifications";

const OTP_SEND_TIMEOUT_MS = 15_000;

export function UserAuthPage({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedNext = searchParams.get("next");
  const preservedNext =
    requestedNext?.startsWith("/") && !requestedNext.startsWith("//")
      ? `?next=${encodeURIComponent(requestedNext)}`
      : "";
  const [target, setTarget] = useState("");
  const [sent, setSent] = useState(false);
  const [otpRequestState, setOtpRequestState] = useState<
    "idle" | "sending" | "sent" | "timed-out" | "failed"
  >("idle");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [specialityOptions, setSpecialityOptions] = useState<
    { value: string; label: string }[]
  >([]);

  useEffect(() => {
    userApi<{ data?: { _id?: string; specialityName?: string }[] }>(
      "/specialities",
    )
      .then(({ data }) => {
        if (Array.isArray(data))
          setSpecialityOptions(
            data.flatMap((item) =>
              item._id && item.specialityName
                ? [{ value: item._id, label: item.specialityName }]
                : [],
            ),
          );
      })
      .catch(() => {
        setSpecialityOptions([]);
        setError(
          "Could not load the registration specialities. Please try again later.",
        );
      });
  }, []);

  async function sendEmailOtp(email: string) {
    const controller = new AbortController();
    const timeoutId = window.setTimeout(
      () => controller.abort(),
      OTP_SEND_TIMEOUT_MS,
    );
    try {
      const response = await userApi<AuthResult>(
        "/auth/user/login/email/send-otp",
        {
          method: "POST",
          body: JSON.stringify({ email }),
          signal: controller.signal,
        },
      );
      if (response.success !== true)
        throw new Error(response.message || "Could not send OTP.");
      setOtpRequestState("sent");
      notifySuccess("One-time code sent.");
    } catch (cause) {
      if (controller.signal.aborted) {
        setOtpRequestState("timed-out");
        notifyWarning(
          "The one-time code request took too long. If a code arrived, enter it; otherwise resend it.",
        );
      } else {
        setOtpRequestState("failed");
        if (
          mode === "login" &&
          cause instanceof Error &&
          /email address is not registered/i.test(cause.message)
        ) {
          setSent(false);
          setTarget("");
          setOtpRequestState("idle");
          notifyError(cause);
          router.replace(`/register${preservedNext}`);
          return;
        }
        notifyError(cause);
      }
    } finally {
      window.clearTimeout(timeoutId);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email") || "")
      .trim()
      .toLowerCase();
    const mobile = String(data.get("mobile") || "").replace(/\D/g, "");
    const otp = String(data.get("otp") || "").trim();
    if (sent && !/^\d{6}$/.test(otp)) {
      setError("Enter the six-digit OTP.");
      return;
    }
    setBusy(true);
    try {
      if (!sent) {
        if (mode === "register") {
          const registration = await userApi<AuthResult>(
            "/auth/user/register",
            {
              method: "POST",
              body: JSON.stringify({
                fullName: String(data.get("fullName")).trim(),
                email,
                mobile,
                affiliation: String(data.get("affiliation")).trim(),
                specialityId: String(data.get("specialityId")),
              }),
            },
          );
          if (registration.success === false)
            throw new Error(registration.message || "Registration failed.");
        }
        setTarget(email);
        setSent(true);
        setOtpRequestState("sending");
        void sendEmailOtp(email);
      } else {
        const response = await userApi<AuthResult>(
          "/auth/user/login/email/verify-otp",
          { method: "POST", body: JSON.stringify({ email: target, otp }) },
        );
        if (response.success !== true)
          throw new Error(response.message || "OTP verification failed.");
        const accessToken = tokenFrom(response);
        if (!accessToken) {
          throw new Error(
            "Login succeeded without an access token. Please try again.",
          );
        }
        saveAccessToken(accessToken);
        const user = await currentUser();
        if (!user)
          throw new Error("Login response did not include a current user.");
        if (user.role !== "user")
          throw new Error("This account cannot access the User Side.");
        sessionStorage.setItem(
          MEMBER_SESSION_KEY,
          JSON.stringify(memberFromUser(user)),
        );
        window.dispatchEvent(new Event("medtalk:member-updated"));
        notifySuccess(
          mode === "register" ? "Your account is ready." : "You are signed in.",
        );
        const next = new URLSearchParams(window.location.search).get("next");
        router.push(
          next?.startsWith("/") && !next.startsWith("//")
            ? next
            : "/member/dashboard",
        );
      }
    } catch (cause) {
      notifyError(cause);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SiteLayout>
      <main className="auth-page">
        <form className="auth-form" onSubmit={submit}>
          <div className="auth-form-heading">
            <Image
              src="/MedTalk-Logo.png"
              alt="Meditalk"
              width={220}
              height={80}
              priority
              style={{
                display: "block",
                objectFit: "contain",
                margin: "0 auto",
              }}
            />
            <h2>
              {mode === "login"
                ? "Sign in to your account"
                : "Create your account"}
            </h2>
          </div>
          {!sent && mode === "register" && (
            <>
              <label>
                Full Name*
                <input
                  name="fullName"
                  autoComplete="name"
                  placeholder="Enter your full name"
                  required
                />
              </label>
              <label>
                Email ID*
                <input
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@hospital.com"
                  required
                />
              </label>
              <div className="form-pair">
                <label>
                  Country code*
                  <CountryCodeField name="phoneCode" defaultValue="+91" />
                </label>
                <label>
                  Mobile Number*
                  <input
                    name="mobile"
                    type="tel"
                    autoComplete="tel-national"
                    placeholder="0123456789"
                    required
                  />
                </label>
              </div>
              <label>
                Hospital / Medical College / Institute Name*
                <input name="affiliation" required />
              </label>
              <label>
                Speciality*
                <FormDropdown
                  name="specialityId"
                  placeholder="Select Your Speciality"
                  required
                  options={specialityOptions}
                />
              </label>
            </>
          )}
          {!sent && mode === "login" && (
            <label>
              Email ID*
              <input
                name="email"
                type="email"
                autoComplete="email"
                placeholder="you@hospital.com"
                required
              />
            </label>
          )}
          {sent && (
            <>
              <p className="otp-notice">
                {otpRequestState === "sending"
                  ? `Requesting a one-time code for ${target}…`
                  : otpRequestState === "timed-out"
                    ? "If a code arrived, enter it below; otherwise resend it."
                    : otpRequestState === "failed"
                      ? "You can request another code below."
                      : "Enter the one-time code sent to your email."}
              </p>
              <label>
                One-time password (OTP)*
                <input
                  name="otp"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="Enter 6-digit OTP"
                  maxLength={6}
                  pattern="[0-9]{6}"
                  required
                />
              </label>
              <button
                className="text-button"
                type="button"
                disabled={busy || otpRequestState === "sending"}
                onClick={async () => {
                  setError("");
                  setOtpRequestState("sending");
                  void sendEmailOtp(target);
                }}
              >
                {otpRequestState === "sending" ? "Sending…" : "Resend OTP"}
              </button>
            </>
          )}
          {!sent && mode === "register" && (
            <label className="terms-check">
              <input type="checkbox" required />
              <span>
                I confirm that my information is correct and accept the{" "}
                <Link href="#terms">Terms of Service</Link>.
              </span>
            </label>
          )}
          {error && <p className="form-error">{error}</p>}
          <button className="button button-primary auth-submit" disabled={busy}>
            {busy
              ? "Please wait…"
              : sent
                ? "Verify OTP"
                : mode === "register"
                  ? "Create account & send OTP"
                  : "Send OTP"}
            <ArrowRight size={16} />
          </button>
          <p className="auth-switch">
            {sent ? (
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setSent(false);
                  setTarget("");
                  setOtpRequestState("idle");
                  setError("");
                }}
              >
                Start over
              </button>
            ) : mode === "login" ? (
              <>
                New to Medtalk Live?{" "}
              <Link href={`/register${preservedNext}`}>
                  Create an account
                </Link>
              </>
            ) : (
              <>
                Already have an account?{" "}
                <Link href={`/login${preservedNext}`}>Sign in</Link>
              </>
            )}
          </p>
        </form>
      </main>
    </SiteLayout>
  );
}
