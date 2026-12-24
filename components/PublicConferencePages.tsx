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
  useMemberSession,
  type ConferenceRegistrationCardState,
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
import {
  conferenceIdFromRegistration,
  conferenceListingRegistrationState,
  conferenceRegistrationPaymentState,
  createCashfreeOrder,
  fetchMyRegistrations,
  findExistingRegistration,
  isConferenceRegistrationConfirmed,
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

type ConferenceRegistrationLookup = {
  registrations: ConferenceRegistration[];
  loading: boolean;
  error: string;
  authenticated: boolean;
};

function useConferenceRegistrationLookup(
  supplied?: ConferenceRegistrationLookup,
): ConferenceRegistrationLookup {
  const { member, ready } = useMemberSession(false);
  const key = member?.id || member?.email || "";
  const [result, setResult] = useState<{
    key: string;
    registrations: ConferenceRegistration[];
    loading: boolean;
    error: string;
  }>({ key: "", registrations: [], loading: true, error: "" });

  useEffect(() => {
    if (supplied || !ready) return;
    if (!member || !getAccessToken()) return;
    let active = true;
    fetchMyRegistrations()
      .then((registrations) => {
        if (active) setResult({ key, registrations, loading: false, error: "" });
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setResult({
          key,
          registrations: [],
          loading: false,
          error:
            cause instanceof Error
              ? cause.message
              : "Could not load your conference registration status.",
        });
      });
    return () => {
      active = false;
    };
  }, [key, member, ready, supplied]);

  if (supplied) return supplied;
  if (ready && !member) {
    return { registrations: [], loading: false, error: "", authenticated: false };
  }
  if (ready && member && !getAccessToken()) {
    return {
      registrations: [],
      loading: false,
      error: "Sign in again to check your conference registration status.",
      authenticated: true,
    };
  }
  if (!ready || (member && result.key !== key)) {
    return { registrations: [], loading: true, error: "", authenticated: Boolean(member) };
  }
  return result.key === key
    ? { ...result, authenticated: Boolean(member) }
    : { registrations: [], loading: false, error: "", authenticated: Boolean(member) };
}

function conferenceRegistrationCardState(
  record: PublicConference,
  lookup: ConferenceRegistrationLookup,
): ConferenceRegistrationCardState {
  if (lookup.loading) return "checking";
  if (lookup.error) return "unknown";

  const matches = lookup.registrations.filter(
    (item) => conferenceIdFromRegistration(item) === record._id,
  );
  const registration =
    matches.find(isConferenceRegistrationConfirmed) || matches[0];
  return conferenceListingRegistrationState(
    registration,
    record.status === "Active",
  );
}

export function ConferenceHighlights({
  variant = "home",
  registrationLookup: suppliedRegistrationLookup,
}: {
  variant?: "home" | "dashboard";
  registrationLookup?: ConferenceRegistrationLookup;
}) {
  const [result, setResult] = useState<{
    records: PublicConference[];
    loading: boolean;
    error: string;
  }>({ records: [], loading: true, error: "" });
  const now = useConferenceClock(result.records);
  const registrationLookup = useConferenceRegistrationLookup(
    suppliedRegistrationLookup,
  );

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
                    registrationState={
                      registrationLookup.authenticated
                        ? conferenceRegistrationCardState(record, registrationLookup)
                        : undefined
                    }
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
  const registrationLookup = useConferenceRegistrationLookup();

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
                registrationState={
                  registrationLookup.authenticated
                    ? conferenceRegistrationCardState(record, registrationLookup)
                    : undefined
                }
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
    paidCouponValidate: (coupon: string) => void;
    paidCouponRegister: (coupon: string) => void;
  } | null>(null);
  const automaticVerification = useRef("");
  const confirmedRegistrationRef = useRef(false);
  const [registration, setRegistration] =
    useState<ConferenceRegistration | null>(null);
  const [registrationLoading, setRegistrationLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [couponCode, setCouponCode] = useState("");
  const [validatedPaidCoupon, setValidatedPaidCoupon] = useState("");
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
        confirmedRegistrationRef.current = false;
        setPaymentStatus("idle");
        setActionError("");
        setActionMessage("");
        setCouponCode("");
        setValidatedPaidCoupon("");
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
        if (active) {
          confirmedRegistrationRef.current = isConferenceRegistrationConfirmed(existing);
          setRegistration(existing);
        }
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

  const applyCashfreeVerification = useCallback(
    (
      result: Awaited<ReturnType<typeof verifyCashfreeOrder>>,
      orderId: string,
      showSuccessToast = false,
    ) => {
      if (confirmedRegistrationRef.current && result.type !== "success") {
        setPaymentStatus("success");
        setActionError("");
        setActionMessage("Your registration is already confirmed.");
        clearStoredCashfreeOrder(orderId);
        return;
      }
      if ("registration" in result && result.registration) {
        setRegistration(result.registration);
      }
      if (result.type === "success") {
        confirmedRegistrationRef.current = true;
        setPaymentStatus("success");
        setActionError("");
        setActionMessage("Your payment is confirmed and your registration is complete.");
        if (showSuccessToast) {
          notifySuccess("Payment verified. Your registration is confirmed.");
        }
        clearStoredCashfreeOrder(orderId);
        window.dispatchEvent(new Event("medtalk:learning-updated"));
      } else if (result.type === "pending") {
        setPaymentStatus("pending");
        setActionError("");
        setActionMessage(
          "Payment is still awaiting confirmation. You can continue checkout or check the status again.",
        );
      } else if (result.type === "failed") {
        setPaymentStatus("failed");
        setActionError("");
        setActionMessage(result.message);
        clearStoredCashfreeOrder(orderId);
      } else if (result.type === "cancelled") {
        setPaymentStatus("cancelled");
        setActionError("");
        setActionMessage(result.message);
        clearStoredCashfreeOrder(orderId);
      } else {
        setPaymentStatus("error");
        setActionMessage("");
        setActionError(
          `${result.message} No payment failure has been assumed. Check the status before trying again.`,
        );
      }
    },
    [],
  );

  useEffect(() => {
    if (!ready || !record || registrationLoading || actionLock.current) return;
    if (registrationIntent === "paid") return;
    if (!getAccessToken()) return;
    const storedOrderId = sessionStorage.getItem(CASHFREE_ORDER_KEY);
    const storedConferenceSlug = sessionStorage.getItem(
      CASHFREE_CONFERENCE_SLUG_KEY,
    );
    const query = new URLSearchParams(window.location.search);
    const queryOrderId = query.get("order_id");
    const storedOrderMatchesConference =
      Boolean(storedOrderId) && storedConferenceSlug === slug;
    if (
      storedOrderId &&
      !storedOrderMatchesConference &&
      storedOrderId !== queryOrderId
    ) {
      clearStoredCashfreeOrder(storedOrderId);
    }
    const orderId =
      queryOrderId ||
      (storedOrderMatchesConference ? storedOrderId : "") ||
      registration?.cashfreeOrderId ||
      "";
    const registrationState = conferenceRegistrationPaymentState(registration);
    if (registrationState === "confirmed") {
      if (orderId) clearStoredCashfreeOrder(orderId);
      return;
    }
    if (!orderId) return;
    const verificationKey = `${slug}:${orderId}:${paymentCheck}`;
    if (automaticVerification.current === verificationKey) return;
    automaticVerification.current = verificationKey;
    let active = true;
    if (storedOrderId !== orderId) {
      sessionStorage.setItem(CASHFREE_ORDER_KEY, orderId);
      sessionStorage.setItem(CASHFREE_CONFERENCE_KEY, record._id);
      sessionStorage.setItem(CASHFREE_CONFERENCE_SLUG_KEY, slug);
      if (registration?._id) {
        sessionStorage.setItem(CASHFREE_REGISTRATION_KEY, registration._id);
      }
    }
    queueMicrotask(() => {
      if (!active) return;
      setProcessing(true);
      setPaymentStatus("pending");
      setActionError("");
      setActionMessage("Checking the latest payment status...");
    });
    verifyCashfreeOrder(orderId)
      .then((result) => {
        if (!active) return;
        const verifiedRegistration =
          "registration" in result ? result.registration : null;
        const storedConferenceId = sessionStorage.getItem(
          CASHFREE_CONFERENCE_KEY,
        );
        const storedOrderConfirmsQuery =
          !queryOrderId || storedOrderId === queryOrderId;
        const orderBelongsToCurrentConference = verifiedRegistration
          ? conferenceIdFromRegistration(verifiedRegistration) === record._id
          : (registration?.cashfreeOrderId === orderId &&
              conferenceIdFromRegistration(registration) === record._id) ||
            (storedConferenceId === record._id && storedOrderConfirmsQuery);
        if (!orderBelongsToCurrentConference) {
          setPaymentStatus("error");
          setActionMessage("");
          setActionError(
            "We could not match this payment to the current conference. Open the matching conference from My Learning and check its status there.",
          );
          return;
        }
        applyCashfreeVerification(result, orderId);
      })
      .catch((cause) => {
        if (!active) return;
        setPaymentStatus("error");
        setActionMessage("");
        setActionError(
          `${cause instanceof Error ? cause.message : "Could not check payment status."} No payment failure has been assumed. Check the status before trying again.`,
        );
      })
      .finally(() => {
        if (active) setProcessing(false);
      });
    return () => {
      active = false;
    };
  }, [
    applyCashfreeVerification,
    paymentCheck,
    ready,
    record,
    registration,
    registrationIntent,
    registrationLoading,
    slug,
  ]);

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
    if (processing || actionLock.current || !record?._id) return;
    actionLock.current = true;
    setProcessing(true);
    setActionError("");
    setActionMessage("");
    let createdOrderId = "";

    const storeOrder = (orderId: string, registrationId: string) => {
      sessionStorage.setItem(CASHFREE_ORDER_KEY, orderId);
      sessionStorage.setItem(CASHFREE_REGISTRATION_KEY, registrationId);
      sessionStorage.setItem(CASHFREE_CONFERENCE_KEY, record._id);
      sessionStorage.setItem(CASHFREE_CONFERENCE_SLUG_KEY, slug);
    };

    try {
      if (!(await ensureAuthenticated("paid"))) return;

      const existing = await findExistingRegistration(record._id).catch(
        () => registration,
      );
      if (existing) {
        confirmedRegistrationRef.current = isConferenceRegistrationConfirmed(existing);
        setRegistration(existing);
      }
      if (isConferenceRegistrationConfirmed(existing)) {
        setPaymentStatus("success");
        setActionMessage("Your registration is already confirmed.");
        notifyInfo("You are already registered and paid.");
        return;
      }

      const storedOrderId = sessionStorage.getItem(CASHFREE_ORDER_KEY);
      const storedOrderSlug = sessionStorage.getItem(
        CASHFREE_CONFERENCE_SLUG_KEY,
      );
      const currentOrderId =
        existing?.cashfreeOrderId ||
        (storedOrderSlug === slug ? storedOrderId : "") ||
        "";
      if (currentOrderId) {
        storeOrder(
          currentOrderId,
          existing?._id ||
            sessionStorage.getItem(CASHFREE_REGISTRATION_KEY) ||
            "",
        );
        const currentStatus = await verifyCashfreeOrder(currentOrderId);
        applyCashfreeVerification(currentStatus, currentOrderId);
        if (currentStatus.type === "success" || currentStatus.type === "error") {
          return;
        }
      }

      const order = await createCashfreeOrder(record._id);
      createdOrderId = order.orderId;
      storeOrder(order.orderId, order.registrationId);
      const checkout = await startCashfreeCheckout(order);
      if (!checkout?.redirect) {
        const verified = await verifyCashfreeOrder(order.orderId);
        applyCashfreeVerification(verified, order.orderId, true);
      }
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : "Could not start payment.";
      const latest = await findExistingRegistration(record._id).catch(
        () => null,
      );
      if (latest) setRegistration(latest);

      if (isConferenceRegistrationConfirmed(latest)) {
        setPaymentStatus("success");
        setActionError("");
        setActionMessage("Your payment is confirmed and your registration is complete.");
        clearStoredCashfreeOrder(createdOrderId || undefined);
        window.dispatchEvent(new Event("medtalk:learning-updated"));
        return;
      }

      const orderId = createdOrderId || latest?.cashfreeOrderId || "";
      if (orderId) {
        storeOrder(orderId, latest?._id || "");
        const verified = await verifyCashfreeOrder(orderId);
        applyCashfreeVerification(verified, orderId);
        if (verified.type !== "error") return;
      } else if (latest) {
        const state = conferenceRegistrationPaymentState(latest);
        setPaymentStatus(
          state === "pending"
            ? "pending"
            : state === "failed"
              ? "failed"
              : state === "cancelled"
                ? "cancelled"
                : "error",
        );
        if (state === "pending") {
          setActionMessage(
            "Your registration is pending. Retry payment to request a current Cashfree session.",
          );
          return;
        }
      }

      setPaymentStatus("error");
      setActionMessage("");
      setActionError(
        `${message} We could not confirm a final payment status, so no failure has been assumed. Check the status before trying again.`,
      );
    } finally {
      actionLock.current = false;
      setProcessing(false);
    }
  }, [
    applyCashfreeVerification,
    ensureAuthenticated,
    processing,
    record,
    registration,
    slug,
  ]);

  const handlePaidCouponValidation = useCallback(
    async (couponInput?: string) => {
      if (processing || actionLock.current || !record?._id) return;
      const coupon = (couponInput ?? couponCode).trim();
      if (!coupon) {
        setActionError("Enter an assigned coupon code.");
        setValidatedPaidCoupon("");
        return;
      }

      actionLock.current = true;
      setProcessing(true);
      setActionError("");
      setActionMessage("");
      try {
        if (!(await ensureAuthenticated("paid-coupon-validate", coupon))) return;
        await validateConferenceCoupon(record._id, coupon);
        setValidatedPaidCoupon(coupon);
        setActionMessage(
          "Coupon is valid. Complete registration below with no payment required.",
        );
        notifySuccess("Coupon validated.");
      } catch (cause) {
        setValidatedPaidCoupon("");
        setActionError(
          cause instanceof Error ? cause.message : "Could not validate this coupon.",
        );
        setActionMessage("");
      } finally {
        actionLock.current = false;
        setProcessing(false);
      }
    },
    [couponCode, ensureAuthenticated, processing, record],
  );

  const handlePaidCouponRegistration = useCallback(
    async (couponInput?: string) => {
      if (processing || actionLock.current || !record?._id) return;
      const coupon = (couponInput ?? couponCode).trim();
      if (!coupon) {
        setActionError("Enter an assigned coupon code.");
        return;
      }

      actionLock.current = true;
      setProcessing(true);
      setActionError("");
      setActionMessage("");
      try {
        if (!(await ensureAuthenticated("paid-coupon-register", coupon))) return;
        await validateConferenceCoupon(record._id, coupon);
        const response = await registerFreeOrRestricted(record._id, coupon);
        if (
          response?.success !== true ||
          response.data?.conferenceType !== "Paid" ||
          response.data.registrationStatus !== "Confirmed" ||
          response.data.paymentStatus !== "NotRequired" ||
          response.data.amount !== 0
        ) {
          throw new Error(
            response?.message ||
              "The coupon registration response did not confirm a zero-amount registration.",
          );
        }
        setRegistration(response.data);
        confirmedRegistrationRef.current = true;
        setPaymentStatus("success");
        setValidatedPaidCoupon("");
        setCouponCode("");
        setActionMessage("Coupon registration confirmed. No payment was required.");
        notifySuccess("Coupon registration confirmed. No payment was required.");
        window.dispatchEvent(new Event("medtalk:learning-updated"));
      } catch (cause) {
        const existing = await findExistingRegistration(record._id).catch(
          () => null,
        );
        if (existing) {
          confirmedRegistrationRef.current = isConferenceRegistrationConfirmed(existing);
          setRegistration(existing);
        }
        if (isConferenceRegistrationConfirmed(existing)) {
          setPaymentStatus("success");
          setActionMessage("Your conference registration is already confirmed.");
          notifyInfo("You are already registered.");
        } else {
          setActionError(
            cause instanceof Error
              ? cause.message
              : "Could not complete coupon registration.",
          );
          setActionMessage("");
        }
      } finally {
        actionLock.current = false;
        setProcessing(false);
      }
    },
    [couponCode, ensureAuthenticated, processing, record],
  );

  useEffect(() => {
    registrationActions.current = {
      free: () => void handleFreeRegistration(),
      restricted: (coupon) => void handleRestrictedRegistration(coupon),
      paid: () => void handlePaidRegistration(),
      paidCouponValidate: (coupon) => void handlePaidCouponValidation(coupon),
      paidCouponRegister: (coupon) => void handlePaidCouponRegistration(coupon),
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
      } else if (
        registrationIntent === "paid-coupon-validate" &&
        record.conferenceType === "Paid"
      ) {
        setCouponCode(requestedCoupon);
        registrationActions.current?.paidCouponValidate(requestedCoupon);
      } else if (
        registrationIntent === "paid-coupon-register" &&
        record.conferenceType === "Paid"
      ) {
        setCouponCode(requestedCoupon);
        registrationActions.current?.paidCouponRegister(requestedCoupon);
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
    handlePaidCouponRegistration,
    handlePaidCouponValidation,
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
      isConferenceRegistrationConfirmed(registration));
  const backendPaymentState = conferenceRegistrationPaymentState(registration);
  const displayedPaymentStatus =
    paymentStatus !== "idle"
      ? paymentStatus
      : backendPaymentState === "pending"
        ? "pending"
        : backendPaymentState === "failed"
          ? "failed"
          : backendPaymentState === "cancelled"
            ? "cancelled"
            : "idle";
  const displayedActionMessage =
    actionMessage ||
    (paymentStatus === "idle" && backendPaymentState === "pending"
      ? "Your registration is pending. Retry payment to request a current Cashfree session."
      : paymentStatus === "idle" && backendPaymentState === "failed"
        ? "Payment did not complete. You can retry from this page."
        : paymentStatus === "idle" && backendPaymentState === "cancelled"
          ? "This registration is not confirmed. You can retry payment."
          : "");
  const paidCouponRegistration =
    registrationConfirmed &&
    registration?.conferenceType === "Paid" &&
    registration.paymentStatus === "NotRequired";
  const confirmedAmountLabel = paidCouponRegistration ? "₹0 · Coupon applied" : amountLabel;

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
                      {paidCouponRegistration
                        ? "Registered with coupon"
                        : conference.type === "Paid"
                          ? "Payment received"
                          : "Access type"}
                    </span>
                    <strong>{confirmedAmountLabel}</strong>
                  </div>
                  <Link
                    className="button button-primary promo-join-button"
                    href={`/member/learning/conferences/${encodeURIComponent(slug)}`}
                  >
                    Open conference access <ArrowRight size={19} />
                  </Link>
                  <span className="promo-join-note">
                    You can return to this conference page or open its halls
                    from My Learning.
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
                      onClick={() => void handlePaidRegistration()}
                      disabled={processing}
                    >
                      {processing
                        ? "Processing..."
                        : displayedPaymentStatus === "pending"
                          ? "Continue payment"
                          : displayedPaymentStatus === "failed" ||
                              displayedPaymentStatus === "cancelled"
                            ? "Retry payment"
                          : displayedPaymentStatus === "error"
                            ? "Try again"
                            : "Pay & Join Now"}
                      <ArrowRight size={19} />
                    </button>
                  )}
                  {!registrationLoading &&
                    conference.type === "Paid" &&
                    !registration &&
                    displayedPaymentStatus === "idle" && (
                      <div className="promo-paid-coupon">
                        <label
                          className="promo-coupon-label"
                          htmlFor="paid-conference-coupon"
                        >
                          Have an assigned coupon?
                        </label>
                        <input
                          id="paid-conference-coupon"
                          className="promo-coupon-input"
                          value={couponCode}
                          onChange={(event) => {
                            setCouponCode(event.target.value);
                            setValidatedPaidCoupon("");
                            setActionError("");
                            setActionMessage("");
                          }}
                          placeholder="Enter your coupon code"
                          disabled={processing}
                        />
                        <p>
                          A valid assigned coupon registers you for ₹0 and skips Cashfree checkout.
                        </p>
                        <button
                          className="button button-outline promo-status-button"
                          type="button"
                          onClick={() => void handlePaidCouponValidation()}
                          disabled={processing || !couponCode.trim()}
                        >
                          {processing
                            ? "Validating..."
                            : validatedPaidCoupon === couponCode.trim()
                              ? "Validate coupon again"
                              : "Validate coupon"}
                        </button>
                        {validatedPaidCoupon === couponCode.trim() && (
                          <button
                            className="button button-primary promo-join-button"
                            type="button"
                            onClick={() =>
                              void handlePaidCouponRegistration(couponCode)
                            }
                            disabled={processing}
                          >
                            {processing
                              ? "Registering..."
                              : "Register with coupon · ₹0"}
                            <ArrowRight size={19} />
                          </button>
                        )}
                      </div>
                    )}
                  {(displayedPaymentStatus === "error" ||
                    displayedPaymentStatus === "pending" ||
                    displayedPaymentStatus === "failed" ||
                    displayedPaymentStatus === "cancelled") && (
                    <button
                      className="button button-outline promo-status-button"
                      type="button"
                      onClick={() => setPaymentCheck((attempt) => attempt + 1)}
                    >
                      Check payment status
                    </button>
                  )}
                  {displayedActionMessage && (
                    <p
                      className={
                        displayedPaymentStatus === "failed" ||
                        displayedPaymentStatus === "cancelled"
                          ? "conference-action-error"
                          : displayedPaymentStatus === "pending"
                            ? "conference-action-pending"
                            : "conference-action-success"
                      }
                      role="status"
                    >
                      {displayedActionMessage}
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
