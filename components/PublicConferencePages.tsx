"use client";

import Image from "next/image";
import Link from "next/link";
import {
  useParams,
  usePathname,
  useRouter,
  useSearchParams,
} from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  CheckCircle2,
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
import { currentUser, getAccessToken, memberFromUser } from "@/lib/user-auth";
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
import { notifyError, notifyInfo, notifySuccess } from "@/lib/notifications";
import { Badge } from "@/components/ui/badge";

const PAGE_SIZE = 12;
const CATEGORIES: ConferenceCategory[] = ["Live", "Upcoming", "Past"];
const LISTING_STATUSES = ["All", ...CATEGORIES] as const;
type ConferenceListStatus = (typeof LISTING_STATUSES)[number];
const CASHFREE_ORDER_KEY = "medtalk-cashfree-order";
const CASHFREE_REGISTRATION_KEY = "medtalk-cashfree-registration";
const CASHFREE_CONFERENCE_KEY = "medtalk-cashfree-conference";
const CASHFREE_CONFERENCE_SLUG_KEY = "medtalk-cashfree-conference-slug";

function clearStoredCashfreeOrder(expectedOrderId?: string) {
  const storedOrderId = sessionStorage.getItem(CASHFREE_ORDER_KEY);
  if (expectedOrderId && storedOrderId !== expectedOrderId) return;
  sessionStorage.removeItem(CASHFREE_ORDER_KEY);
  sessionStorage.removeItem(CASHFREE_REGISTRATION_KEY);
  sessionStorage.removeItem(CASHFREE_CONFERENCE_KEY);
  sessionStorage.removeItem(CASHFREE_CONFERENCE_SLUG_KEY);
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
  const status: ConferenceListStatus = LISTING_STATUSES.includes(
    statusValue as ConferenceListStatus,
  )
    ? (statusValue as ConferenceListStatus)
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
    return status === "All" || category === status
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
    nextStatus: ConferenceListStatus,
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
      title={status === "All" ? "All conferences" : `${status} conferences`}
      // intro="Explore medical meetings using their published schedule. Times are shown in 24-hour format."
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
      <nav
        className="filter-tabs conference-filter-tabs"
        aria-label="Conference status"
      >
        {LISTING_STATUSES.map((item) => (
          <Link
            key={item}
            href={listingHref(item)}
            className={status === item ? "selected" : ""}
            aria-current={status === item ? "page" : undefined}
          >
            {item === "All" ? "All conferences" : item}
          </Link>
        ))}
      </nav>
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
            : status === "All"
              ? "No conferences are available on this page."
              : `No ${status.toLowerCase()} conferences are available on this page.`}
        </div>
      )}
    </PublicMemberPageFrame>
  );
}

export function PublicConferenceDetail() {
  const params = useParams<{ id?: string; slug?: string }>();
  const slug = params.slug || params.id || "";
  const pathname = usePathname();
  const router = useRouter();
  const search = useSearchParams();
  const { member, ready, setMember } = useMemberSession(false);
  const registrationIntent = search.get("register");
  const requestedCoupon = search.get("coupon") || "";
  const autoIntentHandled = useRef("");
  const actionLock = useRef(false);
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
    | "idle"
    | "pending"
    | "success"
    | "failed"
    | "cancelled"
    | "missing"
    | "error"
  >("idle");
  const [result, setResult] = useState<{
    id: string;
    record: PublicConference | null;
    loading: boolean;
    error: string;
  }>({ id: "", record: null, loading: true, error: "" });
  const loading = result.id !== slug || result.loading;
  const error = result.id === slug ? result.error : "";
  const record = result.id === slug ? result.record : null;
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
  }, [slug]);

  useEffect(() => {
    let active = true;
    fetchPublicConference(slug)
      .then((record) => {
        if (active) {
          setResult({ id: slug, record, loading: false, error: "" });
          setNow(Date.now());
        }
      })
      .catch((cause) => {
        if (active)
          setResult({
            id: slug,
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
  }, [slug]);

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
    if (!ready || !record?._id) return;
    let active = true;
    queueMicrotask(() => {
      if (active) {
        setRegistration(null);
        setRegistrationLoading(true);
      }
    });
    if (!getAccessToken()) {
      queueMicrotask(() => setRegistrationLoading(false));
      return;
    }
    findExistingRegistration(record._id)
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
  }, [record?._id, ready, member]);

  useEffect(() => {
    if (!getAccessToken()) return;
    if (!record) return;
    const storedOrderId = sessionStorage.getItem(CASHFREE_ORDER_KEY);
    const storedConferenceSlug = sessionStorage.getItem(
      CASHFREE_CONFERENCE_SLUG_KEY,
    );
    const query = new URLSearchParams(window.location.search);
    const queryOrderId = query.get("order_id");
    const orderId = queryOrderId || storedOrderId;
    if (
      storedOrderId &&
      storedConferenceSlug !== slug &&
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
    verifyCashfreeOrder(orderId)
      .then(async (result) => {
        if (!active) return;
        if (result.type === "success") {
          setRegistration(result.registration);
          setPaymentStatus("success");
          notifySuccess("Payment verified. Your registration is confirmed.");
          clearStoredCashfreeOrder(orderId);
          window.dispatchEvent(new Event("medtalk:learning-updated"));
        } else if (result.type === "pending") {
          setPaymentStatus("pending");
          setActionMessage(
            "Payment is pending. Check its status again before retrying.",
          );
        } else if (result.type === "failed") {
          setPaymentStatus("failed");
          notifyError(result.message);
          setActionError("");
          clearStoredCashfreeOrder(orderId);
        } else if (result.type === "cancelled") {
          setPaymentStatus("cancelled");
          setActionMessage(result.message);
          clearStoredCashfreeOrder(orderId);
        } else if (result.type === "error") {
          setPaymentStatus("error");
          notifyError(result.message);
          setActionError("");
        } else {
          setPaymentStatus("pending");
          setActionMessage(
            "Payment is pending. Check its status again before retrying.",
          );
          clearStoredCashfreeOrder(orderId);
        }
      })
      .catch((cause) => {
        if (!active) return;
        setPaymentStatus("error");
        notifyError(cause, {
          description:
            "The payment status is still unconfirmed. This does not mean payment failed or succeeded.",
        });
        setActionError("");
      })
      .finally(() => {
        if (active) setProcessing(false);
      });
    return () => {
      active = false;
    };
  }, [paymentCheck, record, slug]);

  const ensureAuthenticated = useCallback(
    async (intent: string, coupon = "") => {
      try {
        const user = await currentUser();
        setMember(memberFromUser(user));
        return true;
      } catch {
        const returnParams = new URLSearchParams({ register: intent });
        if (coupon) returnParams.set("coupon", coupon);
        const returnUrl = `${pathname}?${returnParams.toString()}`;
        router.push(`/login?next=${encodeURIComponent(returnUrl)}`);
        return false;
      }
    },
    [pathname, router, setMember],
  );

  const handleFreeRegistration = useCallback(async () => {
    if (
      processing ||
      actionLock.current ||
      !(await ensureAuthenticated("free")) ||
      !record?._id
    )
      return;
    actionLock.current = true;
    setProcessing(true);
    setActionError("");
    setActionMessage("");
    try {
      const response = await registerFreeOrRestricted(record._id);
      if (
        response?.success !== true ||
        response.data?.conferenceType !== "Free" ||
        response.data.registrationStatus !== "Confirmed" ||
        response.data.paymentStatus !== "NotRequired" ||
        response.data.amount !== 0
      ) {
        throw new Error(
          response?.message ||
            "The free registration response did not confirm a zero-amount registration.",
        );
      }
      setRegistration(response.data);
      notifySuccess("Registration confirmed.");
      window.dispatchEvent(new Event("medtalk:learning-updated"));
    } catch (cause) {
      const message =
        cause instanceof Error
          ? cause.message
          : "Could not complete registration.";
      if (/already registered/i.test(message)) {
        const existing = await findExistingRegistration(record._id).catch(
          () => null,
        );
        if (existing) {
          setRegistration(existing);
          if (existing.registrationStatus === "Confirmed") {
            notifyInfo("You are already registered.");
          } else {
            notifyError("Your existing registration is not confirmed.");
          }
        } else {
          notifyError(message);
        }
      } else {
        notifyError(cause);
      }
      setActionError("");
    } finally {
      actionLock.current = false;
      setProcessing(false);
    }
  }, [ensureAuthenticated, processing, record]);

  const handleRestrictedRegistration = useCallback(
    async (couponInput?: string) => {
      if (processing || actionLock.current) return;
      const coupon = (couponInput ?? couponCode).trim();
      if (!(await ensureAuthenticated("restricted", coupon)) || !record?._id)
        return;
      if (!coupon) {
        setActionError("Enter a coupon code.");
        return;
      }
      actionLock.current = true;
      setProcessing(true);
      setActionError("");
      setActionMessage("");
      try {
        await validateConferenceCoupon(record._id, coupon);
        const response = await registerFreeOrRestricted(record._id, coupon);
        if (
          response?.success !== true ||
          response.data?.conferenceType !== "Restricted" ||
          response.data.registrationStatus !== "Confirmed" ||
          response.data.paymentStatus !== "NotRequired"
        ) {
          throw new Error(
            response?.message ||
              "The restricted registration response did not confirm a zero-amount registration.",
          );
        }
        setRegistration(response.data);
        notifySuccess("Coupon accepted. Registration confirmed.");
        window.dispatchEvent(new Event("medtalk:learning-updated"));
      } catch (cause) {
        const message =
          cause instanceof Error
            ? cause.message
            : "Coupon or registration failed.";
        if (/already registered/i.test(message)) {
          const existing = await findExistingRegistration(record._id).catch(
            () => null,
          );
          if (existing) {
            setRegistration(existing);
            if (
              existing.registrationStatus === "Confirmed" &&
              existing.paymentStatus === "NotRequired"
            ) {
              notifyInfo("You are already registered.");
            } else {
              notifyError(message);
            }
          } else {
            notifyError(message);
          }
        } else {
          notifyError(cause);
        }
        setActionError("");
      } finally {
        actionLock.current = false;
        setProcessing(false);
      }
    },
    [couponCode, ensureAuthenticated, processing, record],
  );

  const handlePaidRegistration = useCallback(async () => {
    if (
      processing ||
      actionLock.current ||
      paymentStatus === "pending" ||
      paymentStatus === "error" ||
      !(await ensureAuthenticated("paid")) ||
      !record?._id
    ) {
      return;
    }
    actionLock.current = true;
    setProcessing(true);
    setActionError("");
    setActionMessage("");
    let createdOrderId = "";
    try {
      if (
        registration?.registrationStatus === "Confirmed" &&
        registration.paymentStatus === "Success"
      ) {
        notifyInfo("You are already registered and paid.");
        return;
      }
      const storedOrderId = sessionStorage.getItem(CASHFREE_ORDER_KEY);
      if (storedOrderId) {
        const storedConferenceSlug = sessionStorage.getItem(
          CASHFREE_CONFERENCE_SLUG_KEY,
        );
        if (storedConferenceSlug === slug) {
          setPaymentStatus("pending");
          notifyInfo(
            "Checking the existing payment before starting another checkout.",
          );
          setActionError("");
          setPaymentCheck((attempt) => attempt + 1);
          return;
        }
        clearStoredCashfreeOrder(storedOrderId);
      } else {
        clearStoredCashfreeOrder();
      }
      const order = await createCashfreeOrder(record._id);
      createdOrderId = order.orderId;
      sessionStorage.setItem(CASHFREE_ORDER_KEY, order.orderId);
      sessionStorage.setItem(CASHFREE_REGISTRATION_KEY, order.registrationId);
      sessionStorage.setItem(CASHFREE_CONFERENCE_KEY, record._id);
      sessionStorage.setItem(CASHFREE_CONFERENCE_SLUG_KEY, slug);
      const checkout = await startCashfreeCheckout(order);
      if (!checkout?.redirect) {
        const verified = await verifyCashfreeOrder(order.orderId);
        if (verified.type === "success") {
          setRegistration(verified.registration);
          setPaymentStatus("success");
          notifySuccess("Payment verified. Your registration is confirmed.");
          clearStoredCashfreeOrder(order.orderId);
          window.dispatchEvent(new Event("medtalk:learning-updated"));
        } else if (verified.type === "failed") {
          setPaymentStatus("failed");
          notifyError(verified.message);
          setActionError("");
          clearStoredCashfreeOrder(order.orderId);
        } else if (verified.type === "cancelled") {
          setPaymentStatus("cancelled");
          setActionMessage(verified.message);
          clearStoredCashfreeOrder(order.orderId);
        } else if (verified.type === "pending") {
          setPaymentStatus("pending");
          setActionMessage(
            "Cashfree has not confirmed payment yet. Check its status before retrying.",
          );
        } else {
          setPaymentStatus("error");
          notifyError(verified.message);
          setActionError("");
        }
      }
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : "Could not start payment.";
      if (createdOrderId) setPaymentStatus("error");
      if (/already|exists|payment is completed/i.test(message)) {
        const existing = await findExistingRegistration(record._id).catch(
          () => null,
        );
        if (
          existing?.registrationStatus === "Confirmed" &&
          existing.paymentStatus === "Success"
        ) {
          setRegistration(existing);
          notifyInfo("You are already registered and paid.");
          setActionError("");
        } else if (existing?.cashfreeOrderId) {
          sessionStorage.setItem(CASHFREE_ORDER_KEY, existing.cashfreeOrderId);
          sessionStorage.setItem(CASHFREE_REGISTRATION_KEY, existing._id);
          sessionStorage.setItem(CASHFREE_CONFERENCE_KEY, record._id);
          sessionStorage.setItem(CASHFREE_CONFERENCE_SLUG_KEY, slug);
          notifyInfo(
            "An active or existing payment was found. Verify it before starting another payment.",
          );
          setActionMessage(
            "An active or existing payment was found. Check its status before starting another payment.",
          );
          setPaymentCheck((attempt) => attempt + 1);
        } else {
          notifyError(cause);
          setActionError("");
        }
      } else {
        notifyError(cause);
        setActionError("");
      }
    } finally {
      actionLock.current = false;
      setProcessing(false);
    }
  }, [
    ensureAuthenticated,
    paymentStatus,
    processing,
    record,
    registration,
    slug,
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
    const intentKey = `${slug}:${registrationIntent}:${requestedCoupon}`;
    if (autoIntentHandled.current === intentKey) return;
    autoIntentHandled.current = intentKey;
    router.replace(pathname);
    if (
      registration?.registrationStatus === "Confirmed" &&
      (registration.paymentStatus === "Success" ||
        registration.paymentStatus === "NotRequired")
    ) {
      queueMicrotask(() => notifyInfo("You are already registered."));
      return;
    }
    queueMicrotask(() => {
      if (registrationIntent === "free" && record.conferenceType === "Free") {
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
    member,
    pathname,
    ready,
    record,
    registration,
    registrationIntent,
    registrationLoading,
    requestedCoupon,
    router,
    slug,
    handleFreeRegistration,
    handlePaidRegistration,
    handleRestrictedRegistration,
  ]);

  const category = record ? conferenceCategory(record, now) : null;
  const conference = record ? toConferenceCard(record, category) : null;
  const schedule = conference
    ? `${conference.start}${conference.end ? ` - ${conference.end}` : ""}`
    : "Dates to be announced";
  const amountLabel =
    record?.conferenceType === "Paid" && typeof record.amount === "number"
      ? new Intl.NumberFormat("en-IN", {
          style: "currency",
          currency: "INR",
          maximumFractionDigits: 0,
        }).format(record.amount)
      : record?.conferenceType === "Restricted"
        ? "Coupon access"
        : "Free";
  const registrationConfirmed =
    !registrationLoading &&
    (paymentStatus === "success" ||
      (registration?.registrationStatus === "Confirmed" &&
        (registration.paymentStatus === "Success" ||
          registration.paymentStatus === "NotRequired")));

  return (
    <main className="promo-detail-page public-conference-detail-page">
      <Link
        href={`/member/conferences?status=${category || "Upcoming"}`}
        className="promo-back-link"
      >
        <ArrowLeft size={17} /> {category || "Upcoming"} conferences
      </Link>
      {loading ? (
        <ConferenceDetailSkeleton />
      ) : error ? (
        <div className="empty-note" role="alert">
          {error}
        </div>
      ) : conference ? (
        <>
          <section className="promo-detail-hero">
            <Image
              src={conference.banner || "/conference-placeholder.svg"}
              alt={`${conference.name} conference banner`}
              fill
              priority
              sizes="(max-width: 700px) calc(100vw - 28px), 1180px"
              unoptimized
            />
          </section>
          <section className="promo-detail-content">
            <div className="public-conference-about">
              <span className="eyebrow">ABOUT THE CONFERENCE</span>
              <h2>{conference.name}</h2>
              <ul className="promo-schedule">
                <li>
                  <CalendarDays />
                  {schedule}
                </li>
              </ul>
              <p className="promo-venue">
                <MapPin />
                {conference.venue}
              </p>
              {conference.speciality && <p>{conference.speciality}</p>}
              <div className="promo-detail-tags">
                <Badge variant="outline">
                  {category || "Schedule unavailable"}
                </Badge>
                <Badge variant={conference.type === "Paid" ? "secondary" : "outline"}>
                  {conference.type}
                </Badge>
              </div>
              {conference.details && (
                <div className="conference-description">
                  <h3>About</h3>
                  <p>{conference.details}</p>
                </div>
              )}
              {conference.agenda && (
                <div className="promo-agenda-action">
                  <a
                    className="button button-outline"
                    href={conference.agenda}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ArrowDownToLine size={16} /> Download brochure
                  </a>
                </div>
              )}
            </div>
            <aside
              className={`promo-join-card${registrationConfirmed ? " promo-join-card-confirmed" : ""}`}
            >
              {registrationConfirmed ? (
                <>
                  <div className="promo-confirmed-heading">
                    <span className="promo-confirmed-icon">
                      <CheckCircle2 size={27} />
                    </span>
                    <div>
                      <span className="eyebrow">REGISTRATION CONFIRMED</span>
                      <h2>You’re in.</h2>
                    </div>
                  </div>
                  <p>Your registration for {conference.name} is confirmed.</p>
                  <div className="promo-confirmed-meta">
                    <span>
                      {conference.type === "Paid"
                        ? "Payment received"
                        : "Access type"}
                    </span>
                    <strong>{amountLabel}</strong>
                  </div>
                  <Link
                    className="button button-primary promo-join-button"
                    href="/member/learning"
                  >
                    View in My Learning <ArrowRight size={19} />
                  </Link>
                  <span className="promo-join-note">
                    Your conference access is available in your learning
                    library.
                  </span>
                </>
              ) : (
                <>
                  <span className="eyebrow">BE PART OF IT</span>
                  <h2>Join the conversation.</h2>
                  <p>
                    {member
                      ? "Continue with your conference registration."
                      : "Create your MedTalk Live account to continue with conference registration."}
                  </p>
                  <strong className="promo-amount">{amountLabel}</strong>
                  {registrationLoading ? (
                    <button
                      className="button button-primary promo-join-button"
                      type="button"
                      disabled
                    >
                      Checking registration...
                    </button>
                  ) : conference.type === "Restricted" ? (
                    <>
                      <label
                        className="promo-coupon-label"
                        htmlFor="conference-coupon"
                      >
                        Coupon code
                      </label>
                      <input
                        id="conference-coupon"
                        className="promo-coupon-input"
                        value={couponCode}
                        onChange={(event) => setCouponCode(event.target.value)}
                        placeholder="Enter your coupon code"
                        disabled={processing}
                      />
                      <button
                        className="button button-primary promo-join-button"
                        type="button"
                        onClick={() => void handleRestrictedRegistration()}
                        disabled={processing}
                      >
                        {processing
                          ? "Validating..."
                          : member
                            ? "Validate & Register"
                            : "Pay & Join Now"}
                        <ArrowRight size={19} />
                      </button>
                    </>
                  ) : conference.type === "Free" ? (
                    <button
                      className="button button-primary promo-join-button"
                      type="button"
                      onClick={handleFreeRegistration}
                      disabled={processing}
                    >
                      {processing
                        ? "Registering..."
                        : member
                          ? "Register for free"
                          : "Join now"}
                      <ArrowRight size={19} />
                    </button>
                  ) : (
                    <button
                      className="button button-primary promo-join-button"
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
                            ? "Check payment status"
                            : "Pay & Join Now"}
                      <ArrowRight size={19} />
                    </button>
                  )}
                  {(paymentStatus === "error" ||
                    paymentStatus === "pending") && (
                    <button
                      className="button button-outline promo-status-button"
                      type="button"
                      onClick={() => setPaymentCheck((attempt) => attempt + 1)}
                    >
                      Check payment status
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
                  {!member && (
                    <span className="promo-join-note">
                      Sign in or create an account to continue.
                    </span>
                  )}
                </>
              )}
            </aside>
          </section>
        </>
      ) : (
        <div className="empty-note">This conference could not be found.</div>
      )}
    </main>
  );
}
