"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  CalendarDays,
  MapPin,
  Play,
  Stethoscope,
  Video,
} from "lucide-react";
import type {
  ConferenceCardItem,
  Faculty,
  FacultyVideo,
} from "@/lib/catalog/model";
import { getAccessToken } from "@/lib/user-auth";
import { useMemberSessionState } from "@/components/MemberSession";
import { MemberFrameSkeleton } from "@/components/MemberLoadingSkeletons";
import { Badge } from "@/components/ui/badge";

export type ConferenceRegistrationCardState =
  | "registered"
  | "open"
  | "pending"
  | "failed"
  | "unavailable"
  | "checking"
  | "unknown";

export function useMemberSession(requireAuth = true) {
  const router = useRouter();
  const { member, ready, setMember } = useMemberSessionState();
  // console.log("useMemberSession", { member, ready, requireAuth });

  useEffect(() => {
    if (!requireAuth || !ready || member || getAccessToken()) return;
    const next = `${window.location.pathname}${window.location.search}`;
    router.replace(`/login?next=${encodeURIComponent(next)}`);
  }, [member, ready, requireAuth, router]);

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
          <span className="eyebrow">
            {active ? active.toUpperCase() : "EXPLORE MEDITALK"}
          </span>
          {title && (
            <h1>
              {title}
              <span className="welcome-mark">.</span>
            </h1>
          )}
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
  if (!ready || !member)
    return <MemberFrameSkeleton cards={active !== "profile"} />;

  return (
    <main className="member-page">
      <div className="member-welcome">
        <div>
          <span className="eyebrow">
            {active ? `MY ${active.toUpperCase()}` : "YOUR LEARNING SPACE"}
          </span>
          <h1>
            {title || `Hello, ${member.name}`}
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
  href,
  registrationState,
}: {
  conference: ConferenceCardItem;
  action?: "register" | "dashboard" | "view";
  purchased?: boolean;
  href?: string;
  registrationState?: ConferenceRegistrationCardState;
}) {
  const defaultButtonText =
    action === "view"
      ? conference.status === "Recorded"
        ? "View recording"
        : "View conference"
      : action === "dashboard"
        ? conference.type === "Paid" && !purchased
          ? "Pay now"
          : conference.status === "Live"
            ? "Join now"
            : "View details"
        : "Register";
  const buttonText = registrationState
    ? {
        registered: "Open conference access",
        open: "Register now",
        pending: "Continue payment",
        failed: "Retry payment",
        unavailable: "View details",
        checking: "View details",
        unknown: "View details",
      }[registrationState]
    : defaultButtonText;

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
        <Badge
          variant="ghost"
          className={`absolute top-[11px] left-[11px] ${
            conference.status === "Live"
              ? "text-emerald-700"
              : conference.status === "Upcoming"
                ? "text-violet-700"
                : "text-slate-600"
          }`}
        >
          {conference.status === "Live" ? (
            <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
          ) : null}
          {conference.status}
        </Badge>
      </div>
      <div className="conference-card-body">
        <div className="conference-title-row">
          <h3>{conference.name}</h3>
        </div>
        <p className="info-line">
          <CalendarDays />
          {conference.start}
          {conference.end ? ` – ${conference.end}` : ""}
        </p>
        <p className="info-line">
          <MapPin />
          {conference.venue}
        </p>
        {conference.agenda ? (
          <a
            className="agenda-link"
            href={conference.agenda}
            target="_blank"
            rel="noreferrer"
            download
          >
            <ArrowDownToLine />
            Download Agenda
          </a>
        ) : (
          <span className="agenda-link is-disabled" aria-disabled="true">
            <ArrowDownToLine />
            Download Agenda
          </span>
        )}
        <div className="card-tags">
          <Badge variant="outline">{conference.speciality || "Conference"}</Badge>
          <Badge variant={conference.type === "Paid" ? "secondary" : "outline"}>
            {conference.type}
          </Badge>
          {registrationState && (
            <Badge
              variant={
                registrationState === "registered"
                  ? "default"
                  : registrationState === "failed" || registrationState === "unavailable"
                    ? "destructive"
                    : registrationState === "pending"
                      ? "secondary"
                      : "outline"
              }
            >
              {registrationState === "registered"
                ? "Registered"
                : registrationState === "open"
                  ? "Registration open"
                  : registrationState === "pending"
                    ? "Payment pending"
                    : registrationState === "failed"
                      ? "Payment failed"
                      : registrationState === "unavailable"
                        ? "Registration unavailable"
                        : registrationState === "checking"
                          ? "Checking registration"
                          : "Status unavailable"}
            </Badge>
          )}
        </div>
        <a
          className={`button conference-cta ${registrationState === "unavailable" || registrationState === "unknown" || (action === "view" && registrationState !== "registered") ? "button-outline" : "button-primary"}`}
          href={
            href ||
            (registrationState === "registered"
              ? `/member/learning/conferences/${encodeURIComponent(conference.slug || conference.apiId || String(conference.id))}`
              : registrationState
                ? `/conferences/${encodeURIComponent(conference.slug || conference.apiId || String(conference.id))}`
                : action === "register"
                  ? "/register"
                  : action === "dashboard" &&
                      conference.type === "Paid" &&
                      !purchased
                    ? `/member/checkout/conference/${conference.apiId || conference.id}`
                    : `/conferences/${encodeURIComponent(conference.slug || conference.apiId || String(conference.id))}`)
          }
        >
          {buttonText}
          {conference.status === "Live" && action === "dashboard" ? (
            <Play size={14} fill="currentColor" />
          ) : (
            <ArrowRight size={15} />
          )}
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
      {href && (
        <Link href={href}>
          {link}
          <ArrowRight size={16} />
        </Link>
      )}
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
      href={
        video.type === "Paid" && !purchased
          ? `/member/checkout/video/${video.id}`
          : `/member/videos/${video.id}`
      }
      className={`conference-card faculty-video-card ${compact ? "compact" : ""}`}
    >
      <div className="conference-cover video-thumb">
        <span className="play-button">
          <Play size={17} fill="currentColor" />
        </span>
        <span className="video-duration">
          {video.type === "Paid" ? video.amount : "Free"}
        </span>
      </div>
      <div className="conference-card-body">
        <div className="conference-title-row">
          <h3>{video.title}</h3>
          <Badge variant={video.type === "Paid" ? "secondary" : "outline"}>
            {video.type}
          </Badge>
        </div>
        <p className="info-line">
          <Video />
          {faculty.name}
        </p>
        <p className="info-line">
          <Stethoscope />
          {video.speciality}
        </p>
        <p className="info-line">
          <MapPin />
          {faculty.institute}
        </p>
        <div className="card-tags">
          <Badge variant="outline">Faculty Video</Badge>
          <Badge variant={video.type === "Paid" ? "secondary" : "outline"}>
            {video.type}
          </Badge>
        </div>
        <span className="button conference-cta button-primary">
          {video.type === "Paid" && !purchased
            ? `Pay now · ${video.amount}`
            : "View Video"}{" "}
          <ArrowRight size={15} />
        </span>
      </div>
    </Link>
  );
}
