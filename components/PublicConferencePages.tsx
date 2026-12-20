"use client";

import Image from "next/image";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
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

const PAGE_SIZE = 12;
const CATEGORIES: ConferenceCategory[] = ["Live", "Upcoming", "Past"];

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
    return <div className="member-loading" aria-label="Loading conferences" />;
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
        <div className="member-loading" aria-label="Loading conferences" />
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
        <div
          className="member-loading"
          aria-label="Loading conference details"
        />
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
                Amount: {conference.amount}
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
            {conference.type === "Paid" && (
              <Link
                className="button button-primary public-conference-purchase"
                href={`/member/checkout/conference/${conference.id}`}
              >
                Purchase registration <ArrowRight size={16} />
              </Link>
            )}
            <p className="conference-timezone-note">
              Times are shown in 24-hour format.
            </p>
          </div>
        </article>
      ) : (
        <div className="empty-note">This conference could not be found.</div>
      )}
    </PublicMemberPageFrame>
  );
}
