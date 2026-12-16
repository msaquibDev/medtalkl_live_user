"use client";

import Image from "next/image";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowDownToLine, ArrowLeft, CalendarDays, MapPin } from "lucide-react";
import { ConferenceCard, MemberPageFrame, SectionHeading } from "@/components/MemberComponents";
import {
  fetchPublicConference,
  fetchPublicConferences,
  toConferenceCard,
  type PublicConference,
} from "@/lib/public-conferences";
import { conferenceCategory, type ConferenceCategory } from "@/lib/conference-time";

const PAGE_SIZE = 12;
const CATEGORIES: ConferenceCategory[] = ["Live", "Upcoming", "Past"];
const TYPES = ["All", "Paid", "Free", "Restricted"] as const;

function useConferenceClock(records: PublicConference[]) {
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (records.length === 0) return;
    const update = () => setNow(Date.now());
    const initialTimer = window.setTimeout(update, 0);
    const visibility = () => { if (document.visibilityState === "visible") update(); };
    document.addEventListener("visibilitychange", visibility);
    return () => {
      window.clearTimeout(initialTimer);
      document.removeEventListener("visibilitychange", visibility);
    };
  }, [records]);

  useEffect(() => {
    if (records.length === 0 || now === 0) return;
    const boundaries = records.flatMap((record) => [
      record.startDateTime ? Date.parse(record.startDateTime) : NaN,
      record.endDateTime ? Date.parse(record.endDateTime) : NaN,
    ]).filter((date) => Number.isFinite(date) && date > now);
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

export function ConferenceHighlights({ variant = "home" }: { variant?: "home" | "dashboard" }) {
  const [result, setResult] = useState<{ records: PublicConference[]; loading: boolean; error: string }>({ records: [], loading: true, error: "" });
  const now = useConferenceClock(result.records);

  useEffect(() => {
    let active = true;
    fetchPublicConferences({ type: "All" })
      .then((response) => {
        if (active) setResult({ records: Array.isArray(response.data) ? response.data : [], loading: false, error: "" });
      })
      .catch((cause) => {
        if (active) setResult({ records: [], loading: false, error: cause instanceof Error ? cause.message : "Could not load conferences." });
      });
    return () => { active = false; };
  }, []);

  const home = variant === "home";
  return <>
    {CATEGORIES.map((category, index) => {
      const conferences = result.records.flatMap((record) => {
        const status = conferenceCategory(record, now);
        return status === category ? [{ record, card: toConferenceCard(record, status) }] : [];
      }).slice(0, 4);
      const href = `/member/conferences?status=${category}`;
      return <section className={home ? `content-section ${index % 2 ? "section-tinted" : ""}` : "member-section"} id={`conferences-${category.toLowerCase()}`} key={category}>
        <div className={home ? "section-wrap" : undefined}>
          <SectionHeading kicker={category === "Live" ? "HAPPENING NOW" : category === "Upcoming" ? "SAVE YOUR SEAT" : "RECENT EVENTS"} title={`${category} conferences`} href={href} />
          {result.loading ? <div className="member-loading" aria-label="Loading conferences" /> : result.error ? <div className="empty-note" role="alert">{result.error}</div> : conferences.length ? <div className="conference-grid">{conferences.map(({ record, card }) => <ConferenceCard key={record._id} conference={card} action="view" />)}</div> : <div className="empty-note">No {category.toLowerCase()} conferences are available.</div>}
        </div>
      </section>;
    })}
  </>;
}

export function PublicConferenceListing() {
  const search = useSearchParams();
  const statusValue = search.get("status") || "Upcoming";
  const status: ConferenceCategory = CATEGORIES.includes(statusValue as ConferenceCategory)
    ? statusValue as ConferenceCategory
    : "Upcoming";
  const type = TYPES.includes(search.get("type") as (typeof TYPES)[number])
    ? search.get("type") as (typeof TYPES)[number]
    : "All";
  const page = Math.max(1, Number.parseInt(search.get("page") || "1", 10) || 1);
  const [result, setResult] = useState<{ type: string; records: PublicConference[]; error: string; pending: boolean }>({ type: "", records: [], error: "", pending: true });
  const records = result.type === type ? result.records : [];
  const loading = result.type !== type || result.pending;
  const error = result.type === type ? result.error : "";
  const now = useConferenceClock(records);

  useEffect(() => {
    let active = true;
    fetchPublicConferences({ type })
      .then((response) => {
        if (!active) return;
        setResult({ type, records: Array.isArray(response.data) ? response.data : [], error: "", pending: false });
      })
      .catch((cause) => {
        if (!active) return;
        setResult({ type, records: [], error: cause instanceof Error ? cause.message : "Could not load conferences.", pending: false });
      })
    return () => { active = false; };
  }, [type]);

  const listed = records.flatMap((record) => {
    const category = conferenceCategory(record, now);
    return category === status ? [{ record, card: toConferenceCard(record, category) }] : [];
  });
  const totalPages = Math.max(1, Math.ceil(listed.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const visible = listed.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const listingHref = (nextStatus: ConferenceCategory, nextType = type, nextPage = 1) =>
    `/member/conferences?status=${nextStatus}&type=${nextType}&page=${nextPage}`;

  return (
    <MemberPageFrame
      title={`${status} conferences`}
      intro="Explore medical meetings using their published schedule. Conference timing is shown in India Standard Time."
      active="conferences"
    >
      <div className="filter-tabs">
        {CATEGORIES.map((category) => (
          <Link key={category} className={status === category ? "selected" : ""} href={listingHref(category)}>
            {category}
          </Link>
        ))}
      </div>
      <div className="filter-tabs conference-type-tabs" aria-label="Conference type">
        {TYPES.map((conferenceType) => (
          <Link key={conferenceType} className={type === conferenceType ? "selected" : ""} href={listingHref(status, conferenceType)}>
            {conferenceType}
          </Link>
        ))}
      </div>
      {loading ? <div className="member-loading" aria-label="Loading conferences" /> : error ? (
        <div className="empty-note" role="alert">{error}</div>
      ) : listed.length ? (
        <>
          <div className="conference-grid">
            {visible.map(({ record, card }) => <ConferenceCard key={record._id} conference={card} action="view" />)}
          </div>
          {totalPages > 1 && <nav className="conference-pagination" aria-label="Conference pages">
            {currentPage > 1 ? <Link href={listingHref(status, type, currentPage - 1)}>Previous</Link> : <span>Previous</span>}
            <span>Page {currentPage} of {totalPages}</span>
            {currentPage < totalPages ? <Link href={listingHref(status, type, currentPage + 1)}>Next</Link> : <span>Next</span>}
          </nav>}
        </>
      ) : (
        <div className="empty-note">No {status.toLowerCase()} conferences are available on this page.</div>
      )}
    </MemberPageFrame>
  );
}

export function PublicConferenceDetail() {
  const { id } = useParams<{ id: string }>();
  const [result, setResult] = useState<{ id: string; record: PublicConference | null; loading: boolean; error: string }>({ id: "", record: null, loading: true, error: "" });
  const loading = result.id !== id || result.loading;
  const error = result.id === id ? result.error : "";
  const record = result.id === id ? result.record : null;
  const [now, setNow] = useState(0);

  useEffect(() => {
    let active = true;
    fetchPublicConference(id)
      .then((record) => { if (active) { setResult({ id, record, loading: false, error: "" }); setNow(Date.now()); } })
      .catch((cause) => { if (active) setResult({ id, record: null, loading: false, error: cause instanceof Error ? cause.message : "Could not load this conference." }); });
    return () => { active = false; };
  }, [id]);

  useEffect(() => {
    if (!record || now === 0) return;
    const dates = [record.startDateTime, record.endDateTime]
      .map((date) => date ? Date.parse(date) : NaN)
      .filter((date) => Number.isFinite(date) && date > now);
    if (!dates.length) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(Math.max(Math.min(...dates) - now + 1, 1), 2_147_000_000));
    return () => window.clearTimeout(timer);
  }, [record, now]);

  const category = record ? conferenceCategory(record, now) : null;
  const conference = record ? toConferenceCard(record, category) : null;

  return (
    <MemberPageFrame title={conference?.name || (loading ? "Loading conference" : "Conference details")} intro={conference ? `${category || "Schedule unavailable"} · ${conference.start}` : undefined} active="conferences">
      <Link className="back-to conference-back-button" href={`/member/conferences?status=${category || "Upcoming"}`}><ArrowLeft size={16} /> Back to Conferences</Link>
      {loading ? <div className="member-loading" aria-label="Loading conference details" /> : error ? <div className="empty-note" role="alert">{error}</div> : conference ? (
        <article className="conference-detail-card">
          <div className="conference-detail-cover">
            <Image src={conference.banner || "/conference-placeholder.svg"} alt={`${conference.name} banner`} fill sizes="(max-width: 700px) 92vw, 900px" unoptimized />
            <span className={`conference-state ${(category || "unknown").toLowerCase()}`}>{category || "Schedule unavailable"}</span>
          </div>
          <div className="conference-detail-copy">
            <div className="card-tags"><span>{conference.speciality || "Conference"}</span><span>{conference.type}</span></div>
            <h2>{conference.name}</h2>
            <p><CalendarDays /> {conference.start}{conference.end ? ` – ${conference.end}` : ""}</p>
            <p><MapPin /> {conference.venue}</p>
            {conference.type === "Paid" && conference.amount !== "Free" && <p className="conference-detail-amount">Amount: {conference.amount}</p>}
            {conference.details && <div className="conference-description"><h3>About this conference</h3><p>{conference.details}</p></div>}
            {conference.agenda && <a className="button button-outline" href={conference.agenda} target="_blank" rel="noreferrer"><ArrowDownToLine size={16} /> Download brochure</a>}
            <p className="conference-timezone-note">Schedule displayed in India Standard Time (IST).</p>
          </div>
        </article>
      ) : <div className="empty-note">This conference could not be found.</div>}
    </MemberPageFrame>
  );
}
