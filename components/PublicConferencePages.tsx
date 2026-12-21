"use client";

import Image from "next/image";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  MapPin,
  Search,
  X,
} from "lucide-react";
import {
  ConferenceCard,
  PublicMemberPageFrame,
  SectionHeading,
} from "@/components/MemberComponents";
import {
  fetchPublicConference,
  fetchPublicConferences,
  toConferenceCard,
  type PublicConference,
} from "@/lib/public-conferences";
import {
  conferenceCategory,
  type ConferenceCategory,
} from "@/lib/conference-time";
import {
  currentUser,
  getAccessToken,
  memberFromUser,
} from "@/lib/user-auth";
import { useMemberSession } from "@/components/MemberComponents";
import {
  createCashfreeOrder,
  findExistingRegistration,
  registerFreeOrRestricted,
  startCashfreeCheckout,
  validateConferenceCoupon,
  verifyCashfreeOrder,
  type ConferenceRegistration,
} from "@/lib/conference-registration";
import {
  ConferenceDetailSkeleton,
  ConferenceGridSkeleton,
} from "@/components/MemberLoadingSkeletons";
import { Skeleton } from "@/components/ui/skeleton";

const PAGE_SIZE = 12;
const CATEGORIES: ConferenceCategory[] = ["Live", "Upcoming", "Past"];
const CASHFREE_ORDER_KEY = "medtalk-cashfree-order";
const CASHFREE_REGISTRATION_KEY = "medtalk-cashfree-registration";
const CASHFREE_CONFERENCE_KEY = "medtalk-cashfree-conference";

function clearStoredCashfreeOrder(expectedOrderId?: string) {
  const storedOrderId = sessionStorage.getItem(CASHFREE_ORDER_KEY);
  if (expectedOrderId && storedOrderId !== expectedOrderId) return;
  sessionStorage.removeItem(CASHFREE_ORDER_KEY);
  sessionStorage.removeItem(CASHFREE_REGISTRATION_KEY);
  sessionStorage.removeItem(CASHFREE_CONFERENCE_KEY);
}

function useConferenceClock(records: PublicConference[]) {
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (records.length === 0) return;
    const update = () => setNow(Date.now());
    const initialTimer = window.setTimeout(update, 0);
    const visibility = () => {
      if (document.visibilityState === "visible") update();
    };
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.clearTimeout(initialTimer);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [records]);

  useEffect(() => {
    if (records.length === 0 || now === 0) return;
    const boundaries = records
      .flatMap((record) => [
        record.startDateTime ? Date.parse(record.startDateTime) : NaN,
        record.endDateTime ? Date.parse(record.endDateTime) : NaN,
      ])
      .filter((date) => Number.isFinite(date) && date > now);
    if (boundaries.length === 0) return;
    const nextBoundary = Math.min(...boundaries);
    const timer = window.setTimeout(
      () => setNow(Date.now()),
      Math.min(Math.max(nextBoundary - now + 1, 1), 2_147_000_000),
    );
    return () => window.clearTimeout(timer);
  }, [records, now]);

  return now;
}

export function ConferenceHighlights({
  variant = "home",
}: {
  variant?: "home" | "dashboard";
}) {
  const [result, setResult] = useState<{
    records: PublicConference[];
    loading: boolean;
    error: string;
  }>({ records: [], loading: true, error: "" });
  const now = useConferenceClock(result.records);

  useEffect(() => {
    let active = true;
    fetchPublicConferences({ type: "All" })
      .then((response) => {
        if (active)
          setResult({
            records: Array.isArray(response.data) ? response.data : [],
            loading: false,
            error: "",
          });
      })
      .catch((cause) => {
        if (active)
          setResult({
            records: [],
            loading: false,
            error:
              cause instanceof Error
                ? cause.message
                : "Could not load conferences.",
          });
      });
    return () => {
      active = false;
    };
  }, []);

  const home = variant === "home";
  if (result.loading)
    return (
      <section className={home ? "content-section" : "member-section"}>
        <div className={home ? "section-wrap" : undefined}>
          <div className="section-heading conference-heading-skeleton">
            <div>
              <Skeleton className="skeleton-line skeleton-line-short" />
              <Skeleton className="skeleton-line skeleton-heading" />
            </div>
          </div>
          <ConferenceGridSkeleton count={4} />
        </div>
      </section>
    );
  if (result.error)
    return (
      <p className="empty-note" role="alert">
        {result.error}
      </p>
    );
  return (
    <>
      {CATEGORIES.map((category, index) => {
        const conferences = result.records
          .flatMap((record) => {
            const status = conferenceCategory(record, now);
            return status === category
              ? [{ record, card: toConferenceCard(record, status) }]
              : [];
          })
          .slice(0, 4);
        const href = `/member/conferences?status=${category}`;
        if (conferences.length === 0) return null;
        return (
          <section
            className={
              home
                ? `content-section ${index % 2 ? "section-tinted" : ""}`
                : "member-section"
            }
            id={`conferences-${category.toLowerCase()}`}
            key={category}
          >
            <div className={home ? "section-wrap" : undefined}>
              <SectionHeading
                kicker={
                  category === "Live"
                    ? "HAPPENING NOW"
                    : category === "Upcoming"
                      ? "SAVE YOUR SEAT"
                      : "RECENT EVENTS"
                }
                title={`${category} conferences`}
                href={href}
              />
              <div className="conference-grid">
                {conferences.map(({ record, card }) => (
                  <ConferenceCard
                    key={record._id}
                    conference={card}
                    action="view"
                  />
                ))}
              </div>
            </div>
          </section>
        );
      })}
    </>
  );
}

export function PublicConferenceListing() {
  const search = useSearchParams();
  const router = useRouter();
  const statusValue = search.get("status") || "Upcoming";
  const status: ConferenceCategory = CATEGORIES.includes(
    statusValue as ConferenceCategory,
  )
    ? (statusValue as ConferenceCategory)
    : "Upcoming";
  const query = search.get("q") || "";
  const page = Math.max(1, Number.parseInt(search.get("page") || "1", 10) || 1);
  const [result, setResult] = useState<{
    query: string;
    records: PublicConference[];
    error: string;
    pending: boolean;
  }>({ query: "", records: [], error: "", pending: true });
  const [searchDraft, setSearchDraft] = useState({
    forQuery: query,
    value: query,
  });
  const searchText = searchDraft.forQuery === query ? searchDraft.value : query;
  const records = result.query === query ? result.records : [];
  const loading = result.pending || result.query !== query;
  const error = result.query === query ? result.error : "";
  const now = useConferenceClock(records);

  useEffect(() => {
    let active = true;
    fetchPublicConferences({ type: "All", search: query })
      .then((response) => {
        if (!active) return;
        setResult({
          query,
          records: Array.isArray(response.data) ? response.data : [],
          error: "",
          pending: false,
        });
      })
      .catch((cause) => {
        if (!active) return;
        setResult({
          query,
          records: [],
          error:
            cause instanceof Error
              ? cause.message
              : "Could not load conferences.",
          pending: false,
        });
      });
    return () => {
      active = false;
    };
  }, [query]);

  const categorized = records.flatMap((record) => {
    const category = conferenceCategory(record, now);
    return category === status
      ? [{ record, card: toConferenceCard(record, category) }]
      : [];
  });
  const listed = categorized;
  const totalPages = Math.max(1, Math.ceil(listed.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const visible = listed.slice(
    (currentPage - 1) * PAGE_SIZE,
    currentPage * PAGE_SIZE,
  );

  const listingHref = (
    nextStatus: ConferenceCategory,
    nextPage = 1,
    nextQuery = query,
  ) => {
    const params = new URLSearchParams({
      status: nextStatus,
      page: String(nextPage),
    });
    if (nextQuery) params.set("q", nextQuery);
    return `/member/conferences?${params.toString()}`;
  };

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const nextQuery = String(form.get("q") || "").trim();
    router.push(listingHref(status, 1, nextQuery));
  }

  return (
    <PublicMemberPageFrame
      title={`${status} conferences`}
      intro="Explore medical meetings using their published schedule. Times are shown in 24-hour format."
      active="conferences"
    >
      <form className="conference-search" role="search" onSubmit={submitSearch}>
        <Search size={18} aria-hidden="true" />
        <input
          key={query}
          name="q"
          value={searchText}
          onChange={(event) =>
            setSearchDraft({ forQuery: query, value: event.target.value })
          }
          placeholder="Search conferences by name"
          aria-label="Search conferences by name"
        />
        {searchText && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setSearchDraft({ forQuery: "", value: "" });
              router.push(listingHref(status, 1, ""));
            }}
          >
            <X size={17} />
          </button>
        )}
        <button className="button button-primary" type="submit">
          Search
        </button>
      </form>
      {loading ? (
        <ConferenceGridSkeleton count={8} />
      ) : error ? (
        <div className="empty-note" role="alert">
          {error}
        </div>
      ) : listed.length ? (
        <>
          <div className="conference-grid">
            {visible.map(({ record, card }) => (
              <ConferenceCard
                key={record._id}
                conference={card}
                action="view"
              />
            ))}
          </div>
          {totalPages > 1 && (
            <nav
              className="conference-pagination"
              aria-label="Conference pages"
            >
              {currentPage > 1 ? (
                <Link href={listingHref(status, currentPage - 1)}>
                  Previous
                </Link>
              ) : (
                <span>Previous</span>
              )}
              <span>
                Page {currentPage} of {totalPages}
              </span>
              {currentPage < totalPages ? (
                <Link href={listingHref(status, currentPage + 1)}>Next</Link>
              ) : (
                <span>Next</span>
              )}
            </nav>
          )}
        </>
      ) : (
        <div className="empty-note">
          {query
            ? `No conferences match “${query}”.`
            : `No ${status.toLowerCase()} conferences are available on this page.`}
        </div>
      )}
    </PublicMemberPageFrame>
  );
}

export function PublicConferenceDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const search = useSearchParams();
  const { member, ready, setMember } = useMemberSession(false);
  const registrationIntent = search.get("register");
  const requestedCoupon = search.get("coupon") || "";
  const autoIntentHandled = useRef("");
  const registrationActions = useRef<{
    free: () => void;
    restricted: (coupon: string) => void;
    paid: () => void;
  } | null>(null);
  const [registration, setRegistration] =
    useState<ConferenceRegistration | null>(null);
  const [registrationLoading, setRegistrationLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [couponCode, setCouponCode] = useState("");
  const [actionMessage, setActionMessage] = useState("");
  const [actionError, setActionError] = useState("");
  const [paymentCheck, setPaymentCheck] = useState(0);
  const [paymentStatus, setPaymentStatus] = useState<
    "idle" | "pending" | "success" | "failed" | "cancelled" | "missing" | "error"
  >("idle");
  const [result, setResult] = useState<{
    id: string;
    record: PublicConference | null;
    loading: boolean;
    error: string;
  }>({ id: "", record: null, loading: true, error: "" });
  const loading = result.id !== id || result.loading;
  const error = result.id === id ? result.error : "";
  const record = result.id === id ? result.record : null;
  const [now, setNow] = useState(0);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (active) {
        setPaymentStatus("idle");
        setActionError("");
        setActionMessage("");
      }
    });
    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    let active = true;
    fetchPublicConference(id)
      .then((record) => {
        if (active) {
          setResult({ id, record, loading: false, error: "" });
          setNow(Date.now());
        }
      })
      .catch((cause) => {
        if (active)
          setResult({
            id,
            record: null,
            loading: false,
            error:
              cause instanceof Error
                ? cause.message
                : "Could not load this conference.",
          });
      });
    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    if (!record || now === 0) return;
    const dates = [record.startDateTime, record.endDateTime]
      .map((date) => (date ? Date.parse(date) : NaN))
      .filter((date) => Number.isFinite(date) && date > now);
    if (!dates.length) return;
    const timer = window.setTimeout(
      () => setNow(Date.now()),
      Math.min(Math.max(Math.min(...dates) - now + 1, 1), 2_147_000_000),
    );
    return () => window.clearTimeout(timer);
  }, [record, now]);

  useEffect(() => {
    if (!ready) return;
    let active = true;
    if (!getAccessToken()) {
      queueMicrotask(() => setRegistrationLoading(false));
      return;
    }
    findExistingRegistration(id)
      .then((existing) => {
        if (active) setRegistration(existing);
      })
      .catch(() => {
        if (active) setRegistration(null);
      })
      .finally(() => {
        if (active) setRegistrationLoading(false);
      });
    return () => {
      active = false;
    };
  }, [id, ready, member]);

  useEffect(() => {
    if (!getAccessToken()) return;
    const storedOrderId = sessionStorage.getItem(CASHFREE_ORDER_KEY);
    const storedConferenceId = sessionStorage.getItem(CASHFREE_CONFERENCE_KEY);
    const query = new URLSearchParams(window.location.search);
    const queryOrderId = query.get("order_id");
    const orderId = queryOrderId || storedOrderId;
    if (
      storedOrderId &&
      storedConferenceId !== id &&
      storedOrderId !== queryOrderId
    ) {
      clearStoredCashfreeOrder(storedOrderId);
      if (!queryOrderId) return;
    }
    if (!orderId) return;
    let active = true;
    queueMicrotask(() => {
      if (active) {
        setProcessing(true);
        setPaymentStatus("pending");
        setActionError("");
        setActionMessage("");
      }
    });
    const registrationId =
      query.get("registrationId") ||
      (storedConferenceId === id && storedOrderId === orderId
        ? sessionStorage.getItem(CASHFREE_REGISTRATION_KEY)
        : null);
    verifyCashfreeOrder(orderId, registrationId || undefined)
      .then(async (result) => {
        if (!active) return;
        if (result.type === "success") {
          setRegistration(result.registration);
          setPaymentStatus("success");
          setActionMessage("Payment verified. Your registration is confirmed.");
          clearStoredCashfreeOrder(orderId);
          window.dispatchEvent(new Event("medtalk:learning-updated"));
        } else if (result.type === "pending") {
          setPaymentStatus("pending");
          setActionMessage(
            "Payment is pending. Check its status again before retrying.",
          );
        } else if (result.type === "failed") {
          setPaymentStatus("failed");
          setActionError(result.message);
          clearStoredCashfreeOrder(orderId);
        } else {
          setPaymentStatus("missing");
          setActionError(result.message);
          clearStoredCashfreeOrder(orderId);
        }
      })
      .catch((cause) => {
        if (!active) return;
        setPaymentStatus("error");
        setActionError(
          cause instanceof Error
            ? `Could not retrieve payment status: ${cause.message}. This does not mean payment failed or succeeded.`
            : "Could not retrieve payment status. This does not mean payment failed or succeeded.",
        );
      })
      .finally(() => {
        if (active) setProcessing(false);
      });
    return () => {
      active = false;
    };
  }, [id, paymentCheck]);

  const ensureAuthenticated = useCallback(async (intent: string, coupon = "") => {
    try {
      const user = await currentUser();
      setMember(memberFromUser(user));
      return true;
    } catch {
      const returnParams = new URLSearchParams({ register: intent });
      if (coupon) returnParams.set("coupon", coupon);
      const returnUrl = `/member/conferences/${id}?${returnParams.toString()}`;
      router.push(`/login?next=${encodeURIComponent(returnUrl)}`);
      return false;
    }
  }, [id, router, setMember]);

  const handleFreeRegistration = useCallback(async () => {
    if (processing || !(await ensureAuthenticated("free"))) return;
    setProcessing(true);
    setActionError("");
    setActionMessage("");
    try {
      const response = await registerFreeOrRestricted(id);
      setRegistration(response.data);
      setActionMessage("Registration confirmed.");
      window.dispatchEvent(new Event("medtalk:learning-updated"));
    } catch (cause) {
      const message =
        cause instanceof Error
          ? cause.message
          : "Could not complete registration.";
      if (/already registered/i.test(message)) {
        const existing = await findExistingRegistration(id).catch(() => null);
        if (existing) {
          setRegistration(existing);
          setActionMessage(
            existing.registrationStatus === "Confirmed"
              ? "You are already registered."
              : "Your existing registration is not confirmed.",
          );
        } else {
          setActionError(message);
        }
      } else {
        setActionError(message);
      }
    } finally {
      setProcessing(false);
    }
  }, [ensureAuthenticated, id, processing]);

  const handleRestrictedRegistration = useCallback(async (couponInput?: string) => {
    if (processing) return;
    const coupon = (couponInput ?? couponCode).trim();
    if (!(await ensureAuthenticated("restricted", coupon))) return;
    if (!coupon) {
      setActionError("Enter a coupon code.");
      return;
    }
    setProcessing(true);
    setActionError("");
    setActionMessage("");
    try {
      await validateConferenceCoupon(id, coupon);
      const response = await registerFreeOrRestricted(id, coupon);
      setRegistration(response.data);
      setActionMessage("Coupon accepted. Registration confirmed.");
      window.dispatchEvent(new Event("medtalk:learning-updated"));
    } catch (cause) {
      const message =
        cause instanceof Error
          ? cause.message
          : "Coupon or registration failed.";
      if (/already registered/i.test(message)) {
        const existing = await findExistingRegistration(id).catch(() => null);
        if (existing) setRegistration(existing);
      }
      setActionError(message);
    } finally {
      setProcessing(false);
    }
  }, [couponCode, ensureAuthenticated, id, processing]);

  const handlePaidRegistration = useCallback(async () => {
    if (
      processing ||
      paymentStatus === "pending" ||
      paymentStatus === "error" ||
      !(await ensureAuthenticated("paid"))
    ) {
      return;
    }
    setProcessing(true);
    setActionError("");
    setActionMessage("");
    try {
      if (
        registration?.registrationStatus === "Confirmed" &&
        registration.paymentStatus === "Success"
      ) {
        setActionMessage("You are already registered and paid.");
        return;
      }
      const storedOrderId = sessionStorage.getItem(CASHFREE_ORDER_KEY);
      if (storedOrderId) {
        const storedConferenceId = sessionStorage.getItem(
          CASHFREE_CONFERENCE_KEY,
        );
        if (storedConferenceId === id) {
          setPaymentStatus("pending");
          setActionError("Checking the existing payment before starting another checkout.");
          setPaymentCheck((attempt) => attempt + 1);
          return;
        }
        clearStoredCashfreeOrder(storedOrderId);
      } else {
        clearStoredCashfreeOrder();
      }
      const order = await createCashfreeOrder(id);
      sessionStorage.setItem(CASHFREE_ORDER_KEY, order.orderId);
      sessionStorage.setItem(CASHFREE_REGISTRATION_KEY, order.registrationId);
      sessionStorage.setItem(CASHFREE_CONFERENCE_KEY, id);
      await startCashfreeCheckout(order);
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : "Could not start payment.";
      if (/already|exists|payment is completed/i.test(message)) {
        const existing = await findExistingRegistration(id).catch(() => null);
        if (
          existing?.registrationStatus === "Confirmed" &&
          existing.paymentStatus === "Success"
        ) {
          setRegistration(existing);
          setActionMessage("You are already registered and paid.");
          setActionError("");
        } else if (existing?.cashfreeOrderId) {
          sessionStorage.setItem(CASHFREE_ORDER_KEY, existing.cashfreeOrderId);
          sessionStorage.setItem(CASHFREE_REGISTRATION_KEY, existing._id);
          sessionStorage.setItem(CASHFREE_CONFERENCE_KEY, id);
          setActionMessage(
            "An active or existing payment was found. Verify it before starting another payment.",
          );
          setPaymentCheck((attempt) => attempt + 1);
        } else {
          setActionError(message);
        }
      } else {
        setActionError(message);
      }
    } finally {
      setProcessing(false);
    }
  }, [
    ensureAuthenticated,
    id,
    paymentStatus,
    processing,
    registration,
  ]);

  useEffect(() => {
    registrationActions.current = {
      free: () => void handleFreeRegistration(),
      restricted: (coupon) => void handleRestrictedRegistration(coupon),
      paid: () => void handlePaidRegistration(),
    };
    if (
      !ready ||
      !member ||
      registrationLoading ||
      !record ||
      !registrationIntent
    ) {
      return;
    }
    const intentKey = `${id}:${registrationIntent}:${requestedCoupon}`;
    if (autoIntentHandled.current === intentKey) return;
    autoIntentHandled.current = intentKey;
    router.replace(`/member/conferences/${id}`);
    if (
      registration?.registrationStatus === "Confirmed" &&
      (registration.paymentStatus === "Success" ||
        registration.paymentStatus === "NotRequired")
    ) {
      queueMicrotask(() => setActionMessage("You are already registered."));
      return;
    }
    queueMicrotask(() => {
      if (
        registrationIntent === "free" &&
        record.conferenceType === "Free"
      ) {
        registrationActions.current?.free();
      } else if (
        registrationIntent === "restricted" &&
        record.conferenceType === "Restricted"
      ) {
        setCouponCode(requestedCoupon);
        registrationActions.current?.restricted(requestedCoupon);
      } else if (
        registrationIntent === "paid" &&
        record.conferenceType === "Paid"
      ) {
        registrationActions.current?.paid();
      }
    });
  }, [
    id,
    member,
    ready,
    record,
    registration,
    registrationIntent,
    registrationLoading,
    requestedCoupon,
    router,
    handleFreeRegistration,
    handlePaidRegistration,
    handleRestrictedRegistration,
  ]);

  const category = record ? conferenceCategory(record, now) : null;
  const conference = record ? toConferenceCard(record, category) : null;

  return (
    <PublicMemberPageFrame
      title={
        conference?.name ||
        (loading ? "Loading conference" : "Conference details")
      }
      intro={
        conference
          ? `${category || "Schedule unavailable"} · ${conference.start}${
              conference.end ? ` – ${conference.end}` : ""
            }`
          : undefined
      }
      active="conferences"
    >
      <Link
        className="back-to conference-back-button"
        href={`/member/conferences?status=${category || "Upcoming"}`}
      >
        <ArrowLeft size={16} /> Back to Conferences
      </Link>
      {loading ? (
        <ConferenceDetailSkeleton />
      ) : error ? (
        <div className="empty-note" role="alert">
          {error}
        </div>
      ) : conference ? (
        <article className="conference-detail-card">
          <div className="conference-detail-cover">
            <Image
              src={conference.banner || "/conference-placeholder.svg"}
              alt={`${conference.name} banner`}
              fill
              sizes="(max-width: 700px) 92vw, 900px"
              unoptimized
            />
            <span
              className={`conference-state ${(category || "unknown").toLowerCase()}`}
            >
              {category || "Schedule unavailable"}
            </span>
          </div>
          <div className="conference-detail-copy">
            <div className="card-tags">
              <span>{conference.speciality || "Conference"}</span>
              <span>{conference.type}</span>
            </div>
            <h2>{conference.name}</h2>
            <p>
              <CalendarDays /> {conference.start}
              {conference.end ? ` – ${conference.end}` : ""}
            </p>
            <p>
              <MapPin /> {conference.venue}
            </p>
            {conference.type === "Paid" && conference.amount !== "Free" && (
              <p className="conference-detail-amount">
                Amount: ₹
                {typeof record?.amount === "number"
                  ? record.amount.toLocaleString("en-IN")
                  : conference.amount}
              </p>
            )}
            {conference.details && (
              <div className="conference-description">
                <h3>About this conference</h3>
                <p>{conference.details}</p>
              </div>
            )}
            {conference.agenda && (
              <a
                className="button button-outline"
                href={conference.agenda}
                target="_blank"
                rel="noreferrer"
              >
                <ArrowDownToLine size={16} /> Download brochure
              </a>
            )}
            {registrationLoading ? (
              <button
                className="button button-primary public-conference-purchase"
                type="button"
                disabled
              >
                Checking registration...
              </button>
            ) : registration?.registrationStatus === "Confirmed" &&
              (registration.paymentStatus === "Success" ||
                registration.paymentStatus === "NotRequired") ? (
              <div className="conference-paywall">
                <strong>Already registered</strong>
                <span>Your conference access is confirmed.</span>
                <Link className="button button-primary" href="/member/learning">
                  Open My Learning <ArrowRight size={16} />
                </Link>
              </div>
            ) : conference.type === "Restricted" ? (
              <div className="conference-paywall">
                <label htmlFor="conference-coupon">Coupon code</label>
                <input
                  id="conference-coupon"
                  value={couponCode}
                  onChange={(event) => setCouponCode(event.target.value)}
                  placeholder="Enter your coupon code"
                  disabled={processing}
                />
                <button
                  className="button button-primary"
                  type="button"
                  onClick={() => void handleRestrictedRegistration()}
                  disabled={processing}
                >
                  {processing ? "Validating..." : "Validate & Register"}{" "}
                  <ArrowRight size={16} />
                </button>
              </div>
            ) : conference.type === "Free" ? (
              <button
                className="button button-primary public-conference-purchase"
                type="button"
                onClick={handleFreeRegistration}
                disabled={processing}
              >
                {processing ? "Registering..." : "Register for free"}{" "}
                <ArrowRight size={16} />
              </button>
            ) : (
              <button
                className="button button-primary public-conference-purchase"
                type="button"
                onClick={handlePaidRegistration}
                disabled={
                  processing ||
                  paymentStatus === "pending" ||
                  paymentStatus === "error"
                }
              >
                {processing
                  ? "Processing..."
                  : paymentStatus === "pending"
                    ? "Payment pending"
                    : paymentStatus === "error"
                      ? "Check payment status before retrying"
                    : `Register & Pay ₹${typeof record?.amount === "number" ? record.amount.toLocaleString("en-IN") : "0"}`}{" "}
                <ArrowRight size={16} />
              </button>
            )}
            {actionMessage && (
              <p className="conference-action-success" role="status">
                {actionMessage}
              </p>
            )}
            {actionError && (
              <p className="conference-action-error" role="alert">
                {actionError}
              </p>
            )}
            {paymentStatus === "error" && (
              <button
                className="button button-outline"
                type="button"
                onClick={() => setPaymentCheck((attempt) => attempt + 1)}
              >
                Check payment status
              </button>
            )}
            {/* <p className="conference-timezone-note">
              Times are shown in 24-hour format.
            </p> */}
          </div>
        </article>
      ) : (
        <div className="empty-note">This conference could not be found.</div>
      )}
    </PublicMemberPageFrame>
  );
}
