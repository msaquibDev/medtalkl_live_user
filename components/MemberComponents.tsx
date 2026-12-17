"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  CalendarDays,
  Clock3,
  MapPin,
  Play,
  Stethoscope,
  Video,
} from "lucide-react";
import type { ConferenceCardItem, Faculty, FacultyVideo, Member } from "@/lib/catalog/model";
import { currentUser, getAccessToken, memberFromUser } from "@/lib/user-auth";

const MEMBER_SESSION_KEY = "meditalk-member";

export function useMemberSession(requireAuth = true) {
  const router = useRouter();
  const [member, setMember] = useState<Member | null>(null);
  const [ready, setReady] = useState(() => !requireAuth && !getAccessToken());

  useEffect(() => {
    let active = true;
    if (!getAccessToken()) {
      if (requireAuth) {
        const next = `${window.location.pathname}${window.location.search}`;
        router.replace(`/login?next=${encodeURIComponent(next)}`);
      }
      return () => { active = false; };
    }
    currentUser().then((user) => {
      if (!active) return;
      const current = memberFromUser(user);
      sessionStorage.setItem(MEMBER_SESSION_KEY, JSON.stringify(current));
      setMember(current);
      setReady(true);
    }).catch(() => {
      if (!active) return;
      sessionStorage.removeItem(MEMBER_SESSION_KEY);
      setMember(null);
      setReady(true);
      if (requireAuth) {
        const next = `${window.location.pathname}${window.location.search}`;
        router.replace(`/login?next=${encodeURIComponent(next)}`);
      }
    });
    return () => { active = false; };
  }, [requireAuth, router]);

  return { member, ready, setMember };
}

export function useMemberGuard() {
  return useMemberSession(true);
}

export function PublicMemberPageFrame({
  children,
  title,
  intro,
  active = "",
}: {
  children: ReactNode;
  title?: string;
  intro?: string;
  active?: string;
}) {
  return (
    <main className="member-page">
      <div className="member-welcome">
        <div>
          <span className="eyebrow">{active ? active.toUpperCase() : "EXPLORE MEDITALK"}</span>
          {title && <h1>{title}<span className="welcome-mark">.</span></h1>}
          {intro && <p>{intro}</p>}
        </div>
      </div>
      {children}
    </main>
  );
}

export function MemberPageFrame({
  children,
  title,
  intro,
  active = "",
}: {
  children: ReactNode;
  title?: string;
  intro?: string;
  active?: string;
}) {
  const { member, ready } = useMemberGuard();
  if (!ready || !member) return <div className="member-loading" />;

  return (
    <main className="member-page">
      <div className="member-welcome">
        <div>
          <span className="eyebrow">
            {active ? `MY ${active.toUpperCase()}` : "YOUR LEARNING SPACE"}
          </span>
          <h1>
            {title || `Hello, ${member.name.split(" ")[0]}`}
            <span className="welcome-mark">.</span>
          </h1>
          {intro && <p>{intro}</p>}
        </div>
      </div>
      {children}
    </main>
  );
}

export function ConferenceCard({
  conference,
  action = "register",
  purchased = false,
}: {
  conference: ConferenceCardItem;
  action?: "register" | "dashboard" | "view";
  purchased?: boolean;
}) {
  const [date, time] = conference.start.split("|").map((part) => part.trim());
  const buttonText =
    action === "view"
      ? conference.status === "Recorded" ? "View recording" : "View conference"
      : action === "dashboard"
        ? conference.type === "Paid" && !purchased
          ? "Pay now"
          : conference.status === "Live"
            ? "Join now"
            : "View details"
        : "Register";

  return (
    <article className="conference-card">
      <div className="conference-cover">
        <Image
          src={conference.banner || "/conference-placeholder.svg"}
          alt={`${conference.name} cover`}
          fill
          sizes="(max-width: 700px) 92vw, 360px"
          unoptimized
        />
        <span className={`conference-state ${conference.status.toLowerCase()}`}>
          {conference.status === "Live" ? <i /> : null}
          {conference.status}
        </span>
      </div>
      <div className="conference-card-body">
        <div className="conference-title-row">
          <h3>{conference.name}</h3>
        </div>
        <p className="info-line"><CalendarDays />{date}{conference.end ? ` – ${conference.end.split("|")[0].trim()}` : ""}</p>
        <p className="info-line"><Clock3 />{time || "Time to be announced"}</p>
        <p className="info-line"><MapPin />{conference.venue}</p>
        {conference.agenda ? (
          <a className="agenda-link" href={conference.agenda} target="_blank" rel="noreferrer" download>
            <ArrowDownToLine />Download Agenda
          </a>
        ) : (
          <span className="agenda-link is-disabled" aria-disabled="true">
            <ArrowDownToLine />Download Agenda
          </span>
        )}
        <div className="card-tags">
          <span>{conference.speciality || "Conference"}</span>
          <span>{conference.type}</span>
        </div>
        <a
          className={`button conference-cta ${action === "view" ? "button-outline" : "button-primary"}`}
          href={action === "register" ? "/register" : action === "dashboard" && conference.type === "Paid" && !purchased ? `/member/checkout/conference/${conference.id}` : `/member/conferences/${conference.apiId || conference.id}`}
        >
          {buttonText}
          {conference.status === "Live" && action === "dashboard" ? <Play size={14} fill="currentColor" /> : <ArrowRight size={15} />}
        </a>
      </div>
    </article>
  );
}

export function SectionHeading({
  kicker,
  title,
  href,
  link = "View all",
}: {
  kicker?: string;
  title: string;
  href?: string;
  link?: string;
}) {
  return (
    <div className="section-heading">
      <div>
        {kicker && <span className="eyebrow">{kicker}</span>}
        <h2>{title}</h2>
      </div>
      {href && <Link href={href}>{link}<ArrowRight size={16} /></Link>}
    </div>
  );
}

export function VideoCard({
  video,
  faculty,
  compact = false,
  purchased = false,
}: {
  video: FacultyVideo;
  faculty: Faculty;
  compact?: boolean;
  purchased?: boolean;
}) {
  return (
    <Link
      href={video.type === "Paid" && !purchased ? `/member/checkout/video/${video.id}` : `/member/videos/${video.id}`}
      className={`conference-card faculty-video-card ${compact ? "compact" : ""}`}
    >
      <div className="conference-cover video-thumb">
        <span className="play-button"><Play size={17} fill="currentColor" /></span>
        <span className="video-duration">{video.type === "Paid" ? video.amount : "Free"}</span>
      </div>
      <div className="conference-card-body">
        <div className="conference-title-row">
          <h3>{video.title}</h3>
          <span className={`price-tag ${video.type.toLowerCase()}`}>{video.type}</span>
        </div>
        <p className="info-line"><Video />{faculty.name}</p>
        <p className="info-line"><Stethoscope />{video.speciality}</p>
        <p className="info-line"><MapPin />{faculty.institute}</p>
        <div className="card-tags"><span>Faculty Video</span><span>{video.type}</span></div>
        <span className="button conference-cta button-primary">
          {video.type === "Paid" && !purchased ? `Pay now · ${video.amount}` : "View Video"}{" "}
          <ArrowRight size={15} />
        </span>
      </div>
    </Link>
  );
}
