"use client";

import Image from "next/image";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  ArrowDownToLine,
  ArrowRight,
  BookOpen,
  CalendarDays,
  Clock3,
  MapPin,
  Play,
  Search,
  UsersRound,
  Video,
} from "lucide-react";
import { useCatalog } from "@/components/CatalogProvider";
import type {
  Conference,
  ConferenceCardItem,
  Faculty,
  FacultyVideo,
  Member,
} from "@/lib/catalog/model";
import { formatDateTime } from "@/lib/date-time";
import { promotionalConferences } from "@/lib/promotionalConferences";
import { FormDropdown } from "@/components/FormDropdown";
import { MEMBER_SESSION_KEY } from "@/components/MemberSession";
import {
  currentUser,
  memberFromUser,
  saveAccessToken,
  userApi,
  userFrom,
  type AuthResult,
} from "@/lib/user-auth";
import { MemberAvatar, SiteLayout } from "@/components/MemberSiteLayout";
import {
  ConferenceCard,
  MemberPageFrame,
  PublicMemberPageFrame,
  SectionHeading,
  useMemberGuard,
  useMemberSession,
  VideoCard,
} from "@/components/MemberComponents";
import { ConferenceHighlights } from "@/components/PublicConferencePages";
import {
  canAccessConferenceRegistration,
  conferenceIdFromRegistration,
  fetchMyRegistrations,
  type ConferenceRegistration,
} from "@/lib/conference-registration";
import { fetchPublicConferences } from "@/lib/public-conferences";
import {
  ConferenceGridSkeleton,
  MemberPageSkeleton,
} from "@/components/MemberLoadingSkeletons";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { videoEmbedUrl } from "@/lib/video-urls";
import { notifyError, notifySuccess } from "@/lib/notifications";

const MEMBERS_KEY = "meditalk-members";

type LearningEntitlements = { videoIds: number[]; conferenceIds: number[] };
const EMPTY_ENTITLEMENTS: LearningEntitlements = {
  videoIds: [],
  conferenceIds: [],
};
const DEMO_LEARNING_KEY = "medtalk-demo-learning";
const demoLearningKey = (email?: string) =>
  `${DEMO_LEARNING_KEY}:${email?.toLowerCase() || "guest"}`;

function readDemoLearning(email?: string): LearningEntitlements {
  try {
    const saved = JSON.parse(
      localStorage.getItem(demoLearningKey(email)) || "null",
    ) as Partial<LearningEntitlements> | null;
    return {
      videoIds: Array.isArray(saved?.videoIds)
        ? saved.videoIds.filter(Number.isInteger)
        : [],
      conferenceIds: Array.isArray(saved?.conferenceIds)
        ? saved.conferenceIds.filter(Number.isInteger)
        : [],
    };
  } catch {
    return EMPTY_ENTITLEMENTS;
  }
}

function usePurchasedLearning(email?: string): LearningEntitlements {
  const [entitlements, setEntitlements] =
    useState<LearningEntitlements>(EMPTY_ENTITLEMENTS);
  useEffect(() => {
    if (!email) return;
    let current = true;
    const demo = readDemoLearning(email);
    fetch("/api/member/my-learning", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok)
          throw new Error("Could not load your purchased items.");
        return (await response.json()) as Partial<LearningEntitlements>;
      })
      .then((result) => {
        if (current) {
          setEntitlements({
            videoIds: Array.from(
              new Set([
                ...demo.videoIds,
                ...(Array.isArray(result.videoIds)
                  ? result.videoIds.filter(Number.isInteger)
                  : []),
              ]),
            ),
            conferenceIds: Array.from(
              new Set([
                ...demo.conferenceIds,
                ...(Array.isArray(result.conferenceIds)
                  ? result.conferenceIds.filter(Number.isInteger)
                  : []),
              ]),
            ),
          });
        }
      })
      .catch(() => {
        if (current) setEntitlements(demo);
      });
    return () => {
      current = false;
    };
  }, [email]);
  return email ? entitlements : EMPTY_ENTITLEMENTS;
}

function useConfirmedConferenceRegistrations(member: Member | null) {
  const [result, setResult] = useState<{
    key: string;
    registrations: ConferenceRegistration[];
    allRegistrations: ConferenceRegistration[];
    loading: boolean;
    error: string;
  }>({ key: "", registrations: [], allRegistrations: [], loading: true, error: "" });
  const key = member?.id || member?.email || "";

  useEffect(() => {
    if (!member) return;
    let active = true;
    Promise.all([
      fetchMyRegistrations(),
      fetchPublicConferences({ type: "All" }).catch(() => null),
    ])
      .then(([items, conferencesResponse]) => {
        if (active) {
          const conferenceById = new Map(
            (conferencesResponse?.data || []).map((conference) => [
              conference._id,
              conference,
            ]),
          );
          const enriched: ConferenceRegistration[] = items.map(
            (registration) => {
              const conferenceId = conferenceIdFromRegistration(registration);
              const publicConference = conferenceById.get(conferenceId);
              if (!publicConference) return registration;
              if (typeof registration.conferenceId === "object") {
                return {
                  ...registration,
                  conferenceId: {
                    ...registration.conferenceId,
                    slug:
                      registration.conferenceId.slug || publicConference.slug,
                  },
                };
              }
              return {
                ...registration,
                conferenceId: {
                  _id: conferenceId,
                  slug: publicConference.slug,
                  conferenceName: publicConference.conferenceName,
                  startDateTime: publicConference.startDateTime,
                  endDateTime: publicConference.endDateTime,
                  venue: publicConference.venue,
                  conferenceType: publicConference.conferenceType,
                  amount: publicConference.amount ?? undefined,
                  banner: publicConference.banner,
                  image: publicConference.image,
                  status:
                    publicConference.dynamicStatus || ("Unknown" as const),
                  dynamicStatus: publicConference.dynamicStatus,
                },
              };
            },
          );
          setResult({
            key,
            registrations: enriched.filter(canAccessConferenceRegistration),
            allRegistrations: enriched,
            loading: false,
            error: "",
          });
        }
      })
      .catch((cause) => {
        if (active) {
          setResult({
            key,
            registrations: [],
            allRegistrations: [],
            loading: false,
            error:
              cause instanceof Error
                ? cause.message
                : "Could not load your conference registrations.",
          });
        }
      });
    return () => {
      active = false;
    };
  }, [key, member]);

  return {
    registrations: result.key === key ? result.registrations : [],
    allRegistrations: result.key === key ? result.allRegistrations : [],
    loading: !member || result.key !== key || result.loading,
    error: result.key === key ? result.error : "",
  };
}

export function FacultyVideoDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { faculty, videos } = useCatalog();
  const { member } = useMemberSession(false);
  const video = featuredFacultyVideos(videos, faculty).find(
    (item) => item.id === Number(id),
  );
  const speaker = video ? videoFaculty(video, faculty) : undefined;
  const purchased = usePurchasedLearning(member?.email);
  const unlocked =
    video?.type === "Free" ||
    Boolean(video && purchased.videoIds.includes(video.id));
  const playableLink = Boolean(
    video?.link &&
    video.link !== "#" &&
    !video.link.includes("video.meditalk.in/"),
  );

  return (
    <PublicMemberPageFrame
      title={video?.title || "Faculty Video"}
      intro={
        speaker
          ? `${speaker.name} · ${video?.speciality}`
          : "Watch expert faculty sessions."
      }
      active="learning"
    >
      <Link
        href={speaker ? `/member/faculty/${speaker.id}` : "/member/videos"}
        className="back-to"
      >
        Back to Faculty Videos
      </Link>
      {video && speaker ? (
        <article className="video-detail-card">
          <div className="video-detail-player">
            {unlocked && playableLink ? (
              <iframe
                src={videoEmbedUrl(video.link)}
                title={video.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
              />
            ) : unlocked ? (
              <div className="video-paywall">
                <span className="play-button">
                  <Play size={22} fill="currentColor" />
                </span>
                <h2>Video Coming Soon</h2>
                <p>
                  This demo video will be playable once its video link is
                  connected.
                </p>
              </div>
            ) : (
              <div className="video-paywall">
                <span className="play-button">
                  <Play size={22} fill="currentColor" />
                </span>
                <h2>Unlock this faculty video</h2>
                <p>
                  Complete payment to watch this session and add it to My
                  Learning.
                </p>
                <strong>{video.amount}</strong>
                <button
                  className="button button-primary"
                  type="button"
                  onClick={() =>
                    router.push(`/member/checkout/video/${video.id}`)
                  }
                >
                  Pay now <ArrowRight size={16} />
                </button>
              </div>
            )}
          </div>
          <div className="video-detail-copy">
            <div>
              <Badge variant={video.type === "Paid" ? "secondary" : "outline"}>
                {video.type}
              </Badge>
              <span className="eyebrow">{video.speciality}</span>
            </div>
            <h1>{video.title}</h1>
            <p>
              Presented by{" "}
              <Link href={`/member/faculty/${speaker.id}`}>{speaker.name}</Link>{" "}
              · {speaker.institute}
            </p>
            {unlocked && playableLink && (
              <a
                className="button button-outline"
                href={video.link}
                target="_blank"
                rel="noreferrer"
              >
                Open Video in New Tab <ArrowRight size={15} />
              </a>
            )}
          </div>
        </article>
      ) : (
        <div className="empty-note">This video could not be found.</div>
      )}
    </PublicMemberPageFrame>
  );
}

function padConferences(
  rows: Conference[],
  status: Conference["status"],
  examples: string[],
): Conference[] {
  const list = rows.slice(0, 4);
  while (list.length < 4) {
    const index = list.length;
    list.push({
      id: -(status === "Live" ? 100 : 200) - index,
      name: examples[index % examples.length],
      start:
        status === "Live"
          ? "06 Oct 2026 | 14:00"
          : `${18 + index} Oct 2026 | 09:00`,
      venue: index % 2 ? "Online" : "AIG Hospitals, Hyderabad",
      banner: "/conference-placeholder.svg",
      speciality: [
        "Uro-Oncology",
        "Endourology",
        "General Urology",
        "Andrology",
      ][index],
      amount: index % 2 ? "Free" : "INR 499",
      type: index % 2 ? "Free" : "Paid",
      status,
      attendees: 0,
    });
  }
  return list;
}

function featuredConferences(conferences: Conference[]) {
  const live = padConferences(
    conferences.filter((item) => item.status === "Live"),
    "Live",
    [
      "Live Urology Case Forum",
      "Advances in Endourology",
      "Robotic Surgery Exchange",
      "Uro-Oncology Tumor Board",
    ],
  );
  const upcoming = padConferences(
    conferences.filter((item) => item.status === "Upcoming"),
    "Upcoming",
    [
      "Urology Update 2026",
      "Endourology Masterclass",
      "Precision Oncology Summit",
      "Advances in Andrology",
    ],
  );
  return [live[0], upcoming[0], live[1], upcoming[1]];
}

const DUMMY_HALL_SESSIONS: {
  id: string;
  hall: string;
  day: string;
  title: string;
  length: string;
  type?: string;
  time?: string;
  videoUrl?: string;
}[] = [
  {
    id: "hall-a-day-1",
    hall: "Hall A",
    day: "Day 1",
    title: "Meril Mizzo Endo 4000 Surgical Robotic Case Series",
    type: "Presentation",
    time: "13:00 – 13:30",
    length: "30 min",
    videoUrl:
      "https://usi-video.s3.eu-west-3.amazonaws.com/usicon2026/Hall%20B/Day1/ROBOTIC%20SURGERY%20-%20MIZZO/2026-01-29%2014-05-03.mp4",
  },
  {
    id: "hall-b-day-1",
    hall: "Hall B",
    day: "Day 1",
    title: "Expert Case Discussions",
    length: "36 min",
  },
  {
    id: "hall-a-day-2",
    hall: "Hall A",
    day: "Day 2",
    title: "Advances in Surgical Practice",
    length: "51 min",
  },
  {
    id: "hall-b-day-2",
    hall: "Hall B",
    day: "Day 2",
    title: "Research and Clinical Updates",
    length: "29 min",
  },
];

function featuredFacultyVideos(videos: FacultyVideo[], faculty: Faculty[]) {
  const list = videos.slice(0, 4);
  const titles = [
    "Clinical Decision Making: A Practical Guide",
    "New Approaches to Complex Cases",
    "Evidence Based Care in Practice",
    "A Specialist's Guide to Better Outcomes",
  ];
  while (list.length < 4) {
    const index = list.length;
    const source = videos[0];
    const person = faculty[index % Math.max(faculty.length, 1)];
    list.push(
      source
        ? {
            ...source,
            id: -301 - index,
            title: titles[index],
            facultyId: person?.id ?? source.facultyId,
            speciality: person?.speciality ?? source.speciality,
          }
        : {
            id: -301 - index,
            title: titles[index],
            facultyId: person?.id ?? -1,
            speciality: person?.speciality ?? "Clinical Practice",
            link: "",
            type: "Free",
            amount: "Free",
          },
    );
  }
  return list;
}

function videoFaculty(video: FacultyVideo, faculty: Faculty[]): Faculty {
  return (
    faculty.find((person) => person.id === video.facultyId) || {
      id: video.facultyId,
      name: "Meditalk Faculty",
      email: "",
      phone: "",
      institute: "Meditalk Live",
      speciality: video.speciality,
    }
  );
}

export function PublicHome() {
  const { faculty, videos } = useCatalog();
  const featuredVideos = [...videos.slice(0, 4)];
  while (featuredVideos.length < 4) {
    const index = featuredVideos.length;
    const source = videos[0];
    featuredVideos.push(
      source
        ? {
            ...source,
            id: -301 - index,
            title: [
              "Clinical decision making: a practical guide",
              "New approaches to complex cases",
              "Evidence based care in practice",
              "A specialist’s guide to better outcomes",
            ][index],
            facultyId:
              faculty[index % Math.max(faculty.length, 1)]?.id ||
              source.facultyId,
            speciality:
              faculty[index % Math.max(faculty.length, 1)]?.speciality ||
              source.speciality,
          }
        : {
            id: -301 - index,
            title: [
              "Clinical decision making: a practical guide",
              "New approaches to complex cases",
              "Evidence based care in practice",
              "A specialist’s guide to better outcomes",
            ][index],
            facultyId: faculty[index % Math.max(faculty.length, 1)]?.id || -1,
            speciality:
              faculty[index % Math.max(faculty.length, 1)]?.speciality ||
              "Clinical Practice",
            link: "#",
            type: "Free",
            amount: "Free",
          },
    );
  }
  return (
    <SiteLayout>
      <main className="member-home">
        {/* <section className="home-hero">
          <div className="home-hero-copy">
            <h1>Medtalk.live</h1>
          </div>
        </section> */}
        <ConferenceHighlights variant="home" />
        <section className="content-section">
          <div className="section-wrap">
            <SectionHeading
              // kicker="LEARN FROM LEADERS"
              title="Faculty videos"
              href="/login"
            />
            <div className="learning-grid">
              {featuredVideos.map((video) => {
                const speaker = faculty.find(
                  (person) => person.id === video.facultyId,
                ) ||
                  faculty[0] || {
                    id: -1,
                    name: "Meditalk Faculty",
                    email: "",
                    phone: "",
                    institute: "HealthcareTalk.Live",
                    speciality: video.speciality,
                  };
                return (
                  <VideoCard key={video.id} video={video} faculty={speaker} />
                );
              })}
            </div>
          </div>
        </section>

        {/* <section className="join-banner" id="about">
          <div>
            <span className="eyebrow">YOUR NEXT CHAPTER STARTS HERE</span>
            <h2>
              Good medicine keeps
              <br />
              <em>learning.</em>
            </h2>
          </div>
          <p>
            Build your learning profile, follow your speciality, and keep every
            conference and faculty talk in one place.
          </p>
          <Link href="/register" className="button button-light">
            Join Meditalk Live <ArrowRight size={16} />
          </Link>
        </section> */}
      </main>
    </SiteLayout>
  );
}

export function PromotionalConferencePage() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const conference = promotionalConferences.find(
    (item) => item.slug === params.slug,
  );
  if (!conference) {
    return (
      <SiteLayout>
        <main className="promo-detail-page">
          <div className="promo-not-found">
            <h1>Conference not found</h1>
            <Link className="button button-primary" href="/">
              Back to home
            </Link>
          </div>
        </main>
      </SiteLayout>
    );
  }
  const agendaText = [
    conference.name,
    ...conference.schedule,
    `Venue: ${conference.venue}`,
  ].join("\n");
  return (
    <SiteLayout>
      <main className="promo-detail-page">
        <Link href="/#upcoming" className="promo-back-link">
          Upcoming conferences
        </Link>
        <section className="promo-detail-hero">
          <Image
            src="/common-internal.png"
            alt={`${conference.name} conference information`}
            fill
            priority
            sizes="(max-width: 900px) 100vw, 1180px"
            unoptimized
          />
        </section>
        <section className="promo-detail-content">
          <div>
            <span className="eyebrow">ABOUT THE CONFERENCE</span>
            <h2>{conference.name}</h2>
            <p>{conference.subtitle}</p>
            <div className="promo-detail-tags">
              <Badge variant="outline">{conference.category}</Badge>
              <Badge variant={conference.type === "Paid" ? "secondary" : "outline"}>
                {conference.type}
              </Badge>
            </div>
            <h3>Conference schedule</h3>
            <ul className="promo-schedule">
              {conference.schedule.map((item) => (
                <li key={item}>
                  <CalendarDays />
                  {item}
                </li>
              ))}
            </ul>
            <div className="promo-agenda-action">
              <a
                className="button button-primary"
                href={`data:text/plain;charset=utf-8,${encodeURIComponent(agendaText)}`}
                download={`${conference.slug}-agenda.txt`}
              >
                <ArrowDownToLine size={16} /> Download Agenda
              </a>
            </div>
            <h3>Venue</h3>
            <p className="promo-venue">
              <MapPin />
              {conference.venue}
            </p>
          </div>
          <aside className="promo-join-card">
            <span className="eyebrow">BE PART OF IT</span>
            {/* <h2>Join the conversation.</h2> */}
            <p>
              Create your Meditalk Live account to continue with conference
              registration.
            </p>
            <strong className="promo-amount">₹ 999</strong>
            <button
              className="button button-primary promo-join-button"
              onClick={() => router.push("/register")}
            >
              Join now <ArrowRight size={19} />
            </button>
            <span className="promo-join-note">
              Registration details will be shared during sign-up.
            </span>
          </aside>
        </section>
      </main>
    </SiteLayout>
  );
}

export function AuthPage({ mode }: { mode: "login" | "register" }) {
  const { specialities } = useCatalog();
  const router = useRouter();
  const [error, setError] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [pendingMember, setPendingMember] = useState<Member | null>(null);
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email")).trim().toLowerCase();
    let members: (Member & { password?: string })[] = [];
    try {
      members = JSON.parse(
        localStorage.getItem(MEMBERS_KEY) || "[]",
      ) as (Member & { password?: string })[];
    } catch {
      members = [];
    }
    if (!otpSent) {
      let profile: Member;
      if (mode === "register") {
        if (members.some((item) => item.email === email)) {
          setError(
            "An account with this email already exists. Please sign in.",
          );
          return;
        }
        profile = {
          name: String(data.get("name")),
          email,
          phoneCode: String(data.get("phoneCode")),
          mobile: String(data.get("mobile")),
          institute: String(data.get("institute")),
          speciality: String(data.get("speciality")),
        };
      } else {
        const existing = members.find((item) => item.email === email);
        if (!existing) {
          setError(
            "We couldn’t find an account with that email. Please register first.",
          );
          return;
        }
        profile = Object.fromEntries(
          Object.entries(existing).filter(([key]) => key !== "password"),
        ) as Member;
      }
      setPendingMember(profile);
      setOtpSent(true);
      return;
    }
    if (String(data.get("otp")).trim() !== "123456" || !pendingMember) {
      setError("That code isn’t correct. For this demo, enter 123456.");
      return;
    }
    if (mode === "register") {
      try {
        members = JSON.parse(
          localStorage.getItem(MEMBERS_KEY) || "[]",
        ) as (Member & { password?: string })[];
      } catch {
        members = [];
      }
      if (members.some((item) => item.email === pendingMember.email)) {
        setError("An account with this email already exists. Please sign in.");
        return;
      }
      localStorage.setItem(
        MEMBERS_KEY,
        JSON.stringify([...members, pendingMember]),
      );
    }
    sessionStorage.setItem(MEMBER_SESSION_KEY, JSON.stringify(pendingMember));
    const next = new URLSearchParams(window.location.search).get("next");
    router.push(next?.startsWith("/") ? next : "/member/dashboard");
  }
  return (
    <SiteLayout>
      <main className="auth-page">
        <form className="auth-form" onSubmit={submit}>
          <div
            className="auth-form-heading"
            style={{
              margin: "0 0 36px",

              padding: 0,
              width: "100%",
              maxWidth: "100%",
            }}
          >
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
            <h2
              style={{
                marginTop: 11,
                marginBottom: 13,
                marginLeft: 0,
                marginRight: 0,
                textAlign: "center" /* only if you want the h2 centered too */,
              }}
            >
              {mode === "login"
                ? "Sign in to your account"
                : "Join the community"}
            </h2>
          </div>
          {!otpSent && mode === "register" && (
            <>
              <label>
                Full Name*
                <input
                  name="name"
                  autoComplete="name"
                  placeholder="Dr. Ananya Sharma"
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
                  Phone Code*
                  <FormDropdown
                    name="phoneCode"
                    defaultValue="+91"
                    options={["+91", "+1", "+44", "+971"].map((value) => ({
                      value,
                      label: value,
                    }))}
                  />
                </label>
                <label>
                  Mobile Number*
                  <input
                    name="mobile"
                    type="tel"
                    autoComplete="tel-national"
                    placeholder="98765 43210"
                    required
                  />
                </label>
              </div>
              <label>
                Hospital / Medical College / Institute Name*
                <input
                  name="institute"
                  placeholder="Your institution"
                  required
                />
              </label>
              <label>
                Speciality*
                <FormDropdown
                  name="speciality"
                  placeholder="Select Your Speciality"
                  required
                  options={specialities.map((item) => ({
                    value: item.name,
                    label: item.name,
                  }))}
                />
              </label>
            </>
          )}
          {!otpSent && mode === "login" && (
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
          {otpSent && (
            <>
              <p className="otp-notice">
                A one-time code has been sent to {pendingMember?.email} and{" "}
                {pendingMember?.phoneCode} {pendingMember?.mobile}. For this
                demo, enter <strong>123456</strong>.
              </p>
              <label>
                One-time password (OTP)*
                <input
                  name="otp"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="Enter 6-digit OTP"
                  maxLength={6}
                  required
                />
              </label>
            </>
          )}
          {!otpSent && mode === "register" && (
            <label className="terms-check">
              <input type="checkbox" required />
              <span>
                I confirm that my information is correct and accept the{" "}
                <Link href="#terms">Terms of Service</Link>.
              </span>
            </label>
          )}
          {error && <p className="form-error">{error}</p>}
          <button className="button button-primary auth-submit">
            {otpSent ? "Verify OTP" : "Send OTP"}
            <ArrowRight size={16} />
          </button>
          <p className="auth-switch">
            {otpSent
              ? "Wrong details?"
              : mode === "login"
                ? "New to Medtalk Live?"
                : "Already have an account?"}{" "}
            {otpSent ? (
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  setOtpSent(false);
                  setPendingMember(null);
                  setError("");
                }}
              >
                Start over
              </button>
            ) : (
              <Link href={mode === "login" ? "/register" : "/login"}>
                {mode === "login" ? "Create an account" : "Sign in"}
              </Link>
            )}
          </p>
        </form>
      </main>
    </SiteLayout>
  );
}

export function MemberDashboard() {
  const { faculty, videos } = useCatalog();
  const { member } = useMemberGuard();
  const purchased = usePurchasedLearning(member?.email);
  const registeredConferences = useConfirmedConferenceRegistrations(member);
  if (!member) return <MemberPageSkeleton />;
  const featuredVideos = featuredFacultyVideos(videos, faculty);
  const learn = featuredVideos
    .filter((video) => purchased.videoIds.includes(video.id))
    .slice(0, 4);
  const shortcuts = [
    {
      href: "/member/conferences?status=Live",
      title: "Live Conferences",
      description: "Join sessions happening now",
      icon: Video,
      tone: "live-shortcut",
    },
    {
      href: "/member/conferences?status=Upcoming",
      title: "Upcoming Conferences",
      description: "Explore what is coming next",
      icon: CalendarDays,
      tone: "upcoming-shortcut",
    },
    {
      href: "/member/conferences?status=Past",
      title: "Past Conferences",
      description: "Review completed conferences",
      icon: Play,
      tone: "recorded-shortcut",
    },
    {
      href: "/member/faculty",
      title: "Faculty",
      description: "Meet expert clinicians",
      icon: UsersRound,
      tone: "faculty-shortcut",
    },
    {
      href: "/member/videos",
      title: "Faculty Video",
      description: "Browse talks and lessons",
      icon: Video,
      tone: "faculty-video-shortcut",
    },
    {
      href: "/member/learning",
      title: "My Learning",
      description: `${purchased.videoIds.length + registeredConferences.registrations.length} learning item${purchased.videoIds.length + registeredConferences.registrations.length === 1 ? "" : "s"} available`,
      icon: BookOpen,
      tone: "learning-shortcut",
    },
  ];
  return (
    <MemberPageFrame>
      <div className="dashboard-shortcuts">
        {shortcuts.map(({ href, title, description, icon: Icon, tone }) => (
          <Link href={href} key={title} className="dashboard-shortcut-card">
            <span className={`shortcut-icon ${tone}`}>
              <Icon />
            </span>
            <b>{title}</b>
            <small>{description}</small>
            <ArrowRight />
          </Link>
        ))}
      </div>
      <ConferenceHighlights
        variant="dashboard"
        registrationLookup={{
          registrations: registeredConferences.allRegistrations,
          loading: registeredConferences.loading,
          error: registeredConferences.error,
          authenticated: true,
        }}
      />
      <section className="member-section">
        <SectionHeading
          kicker="LEARN FROM EXPERTS"
          title="Faculty Videos"
          href="/member/videos"
        />
        <div className="learning-grid">
          {featuredVideos.map((video) => (
            <VideoCard
              key={video.id}
              video={video}
              faculty={videoFaculty(video, faculty)}
              purchased={purchased.videoIds.includes(video.id)}
            />
          ))}
        </div>
      </section>
      <section className="member-section">
        <SectionHeading
          kicker="KEEP LEARNING"
          title="My learning"
          href="/member/learning"
        />
        {registeredConferences.loading ? (
          <ConferenceGridSkeleton count={4} />
        ) : registeredConferences.error ? (
          <div className="empty-note" role="alert">
            {registeredConferences.error}
          </div>
        ) : (
          <div className="conference-grid">
            {registeredConferences.registrations.map((registration) => (
              <ConferenceCard
                key={registration._id}
                conference={conferenceCardFromRegistration(registration)}
                registrationState="registered"
                href={registeredConferenceHref(registration)}
              />
            ))}
          </div>
        )}
        <div className="learning-grid">
          {learn.map((video) => (
            <VideoCard
              key={video.id}
              video={video}
              faculty={videoFaculty(video, faculty)}
              compact
              purchased
            />
          ))}
        </div>
        {learn.length === 0 &&
          !registeredConferences.loading &&
          !registeredConferences.error &&
          registeredConferences.registrations.length === 0 && (
            <div className="empty-note">
              Your learning library is ready for its first video or conference.
            </div>
          )}
      </section>
      <section className="member-section">
        <SectionHeading
          kicker="MEET YOUR PEERS"
          title="Faculty to follow"
          href="/member/faculty"
        />
        <div className="faculty-row">
          {faculty.slice(0, 4).map((person) => (
            <FacultyCard
              key={person.id}
              faculty={person}
              count={
                videos.filter((video) => video.facultyId === person.id).length
              }
            />
          ))}
        </div>
      </section>
    </MemberPageFrame>
  );
}

function FacultyCard({ faculty, count }: { faculty: Faculty; count: number }) {
  return (
    <Link href={`/member/faculty/${faculty.id}`} className="faculty-card">
      <span className="faculty-avatar">
        {faculty.name
          .replace("Dr. ", "")
          .split(" ")
          .map((part) => part[0])
          .slice(0, 2)
          .join("")}
      </span>
      <div>
        <h3>{faculty.name}</h3>
        <p>{faculty.speciality}</p>
        <small>{faculty.institute}</small>
        <b>
          {count} {count === 1 ? "video" : "videos"}
          <ArrowRight size={13} />
        </b>
      </div>
    </Link>
  );
}

export function ConferenceListing() {
  const { conferences } = useCatalog();
  const { member } = useMemberGuard();
  const purchased = usePurchasedLearning(member?.email);
  const search = useSearchParams();
  const status = search.get("status") || "Live";
  const list = conferences.filter((item) => item.status === status);
  return (
    <MemberPageFrame
      title={status === "Live" ? "Live conferences" : `${status} conferences`}
      intro="Explore medical meetings curated for your learning."
      active="conferences"
    >
      <div className="filter-tabs">
        {["Live", "Upcoming", "Recorded"].map((item) => (
          <Link
            key={item}
            href={`/member/conferences?status=${item}`}
            className={status === item ? "selected" : ""}
          >
            {item}
            <span>
              {conferences.filter((event) => event.status === item).length}
            </span>
          </Link>
        ))}
      </div>
      {list.length ? (
        <div className="conference-grid">
          {list.map((item) => (
            <ConferenceCard
              key={item.id}
              conference={item}
              action={status === "Recorded" ? "view" : "dashboard"}
              purchased={purchased.conferenceIds.includes(item.id)}
            />
          ))}
        </div>
      ) : (
        <div className="empty-note">
          No {status.toLowerCase()} conferences yet. We’ll share new sessions
          here as soon as they’re announced.
        </div>
      )}
    </MemberPageFrame>
  );
}

export function ConferenceDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { conferences } = useCatalog();
  const { member } = useMemberGuard();
  const conference =
    conferences.find((item) => item.id === Number(id)) ||
    featuredConferences(conferences).find((item) => item.id === Number(id));
  const purchased = usePurchasedLearning(member?.email);
  const hasAccess = Boolean(
    conference &&
    (conference.type === "Free" ||
      purchased.conferenceIds.includes(conference.id)),
  );

  return (
    <MemberPageFrame
      title={conference?.name || "Conference Details"}
      intro={
        conference
          ? `${conference.status} · ${conference.start || "Date to be announced"}${
              conference.end ? ` – ${conference.end}` : ""
            }`
          : "Conference details"
      }
      active="conferences"
    >
      <Link
        href={`/member/conferences?status=${conference?.status || "Live"}`}
        className="back-to"
      >
        Back to Conferences
      </Link>
      {conference ? (
        <>
          <article className="conference-detail-card">
            <div className="conference-detail-cover">
              <Image
                src={conference.banner || "/conference-placeholder.svg"}
                alt={`${conference.name} cover`}
                fill
                sizes="(max-width: 700px) 92vw, 900px"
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
            <div className="conference-detail-copy">
              <div className="card-tags">
                <Badge variant="outline">
                  {conference.speciality || "Conference"}
                </Badge>
                <Badge variant={conference.type === "Paid" ? "secondary" : "outline"}>
                  {conference.type}
                </Badge>
              </div>
              <h2>{conference.name}</h2>
              <p>
                <CalendarDays /> {conference.start || "Date to be announced"}
                {conference.end ? ` – ${conference.end}` : ""}
              </p>
              <p>
                <MapPin /> {conference.venue || "Venue to be announced"}
              </p>
              {conference.type === "Paid" && !hasAccess ? (
                <div className="conference-paywall">
                  <strong>{conference.amount}</strong>
                  <span>Purchase access to join or watch this conference.</span>
                  <button
                    className="button button-primary"
                    type="button"
                    onClick={() =>
                      router.push(
                        `/member/checkout/conference/${conference.id}`,
                      )
                    }
                  >
                    Pay now <ArrowRight size={16} />
                  </button>
                </div>
              ) : (
                <div className="conference-session-intro">
                  <Video />
                  <span>Choose a hall and day below to view its sessions.</span>
                </div>
              )}
            </div>
          </article>
          <section className="conference-sessions">
            <div className="section-heading">
              <div>
                <span className="eyebrow">CONFERENCE PROGRAM</span>
                <h2>Hall-wise videos</h2>
              </div>
              <span className="conference-session-count">
                {DUMMY_HALL_SESSIONS.length} Sessions
              </span>
            </div>
            <div className="conference-session-grid">
              {DUMMY_HALL_SESSIONS.map((session, index) => (
                <article
                  className={`conference-session-card tone-${index % 4}`}
                  key={session.id}
                >
                  <div className="conference-session-cover">
                    <span>{session.hall}</span>
                    <b>{session.day}</b>
                    <div className="conference-session-play">
                      <Play size={22} fill="currentColor" />
                    </div>
                    <small>{session.length}</small>
                  </div>
                  <div className="conference-session-body">
                    <span className="eyebrow">
                      {session.type ||
                        `${conference.status.toUpperCase()} SESSION`}
                    </span>
                    <h3>{session.title}</h3>
                    <p>{session.time || `${session.hall} | ${session.day}`}</p>
                    {hasAccess ? (
                      <Link
                        className="button button-outline"
                        href={`/member/conferences/${conference.id}/sessions/${session.id}`}
                      >
                        {conference.status === "Live"
                          ? "Join Hall"
                          : conference.status === "Recorded"
                            ? "Watch Video"
                            : "View Session"}
                        <ArrowRight size={15} />
                      </Link>
                    ) : (
                      <button
                        className="button button-outline"
                        type="button"
                        onClick={() =>
                          router.push(
                            `/member/checkout/conference/${conference.id}`,
                          )
                        }
                      >
                        Pay to Watch <ArrowRight size={15} />
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>
        </>
      ) : (
        <div className="empty-note">This conference could not be found.</div>
      )}
    </MemberPageFrame>
  );
}

export function ConferenceSessionDetail() {
  const { id, sessionId } = useParams<{ id: string; sessionId: string }>();
  const router = useRouter();
  const { conferences } = useCatalog();
  const { member } = useMemberGuard();
  const conference =
    conferences.find((item) => item.id === Number(id)) ||
    featuredConferences(conferences).find((item) => item.id === Number(id));
  const session = DUMMY_HALL_SESSIONS.find((item) => item.id === sessionId);
  const purchased = usePurchasedLearning(member?.email);
  const hasAccess = Boolean(
    conference &&
    (conference.type === "Free" ||
      purchased.conferenceIds.includes(conference.id)),
  );
  const playableLink = Boolean(
    session?.videoUrl ||
    (conference?.accessLink &&
      conference.accessLink !== "#" &&
      !conference.accessLink.includes("video.meditalk.in/")),
  );
  const agendaText = conference
    ? [
        conference.name,
        conference.start,
        ...DUMMY_HALL_SESSIONS.map(
          (item) =>
            `${item.hall} | ${item.day}${item.time ? ` | ${item.time}` : ""} | ${item.title} (${item.length})`,
        ),
        `Venue: ${conference.venue}`,
      ].join("\n")
    : "";

  return (
    <MemberPageFrame
      title={session?.title || "Conference Video"}
      intro={
        conference
          ? `${session?.hall || "Hall"} | ${session?.day || "Day"} | ${conference.name}`
          : "Watch a conference session."
      }
      active="conferences"
    >
      <Link href={`/member/conferences/${id}`} className="back-to">
        Back to {conference?.name || "Conference"}
      </Link>
      {conference && session ? (
        <article className="video-detail-card">
          <div className="video-detail-player">
            {!hasAccess ? (
              <div className="video-paywall">
                <span className="play-button">
                  <Play size={22} fill="currentColor" />
                </span>
                <h2>Unlock This Conference</h2>
                <p>Purchase conference access to watch this hall and day.</p>
                <strong>{conference.amount}</strong>
                <button
                  className="button button-primary"
                  type="button"
                  onClick={() =>
                    router.push(`/member/checkout/conference/${conference.id}`)
                  }
                >
                  Pay now <ArrowRight size={16} />
                </button>
              </div>
            ) : conference.status === "Upcoming" ? (
              <div className="video-paywall">
                <span className="play-button">
                  <Play size={22} fill="currentColor" />
                </span>
                <h2>Session Starts Soon</h2>
                <p>
                  This hall video will be available when the conference begins.
                </p>
              </div>
            ) : session.videoUrl ? (
              <video
                src={session.videoUrl}
                controls
                playsInline
                preload="metadata"
                aria-label={`${session.title} video`}
              />
            ) : playableLink ? (
              <iframe
                src={videoEmbedUrl(conference.accessLink!)}
                title={`${session.title} - ${session.hall}, ${session.day}`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
              />
            ) : (
              <div className="video-paywall">
                <span className="play-button">
                  <Play size={22} fill="currentColor" />
                </span>
                <h2>Video Coming Soon</h2>
                <p>
                  This demo session is ready for its hall-specific video link
                  from the admin API.
                </p>
              </div>
            )}
          </div>
          <div className="video-detail-copy">
            <div>
              <Badge variant="outline">{session.hall}</Badge>
              <span className="eyebrow">
                {session.day} | {conference.status}
              </span>
            </div>
            {session.type && <p>{session.type}</p>}
            {session.time && (
              <p>
                <Clock3 /> {session.time}
              </p>
            )}
            <div className="session-action-buttons">
              <a
                className="button button-outline"
                href={
                  conference.agenda ||
                  `data:text/plain;charset=utf-8,${encodeURIComponent(agendaText)}`
                }
                download={`${conference.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-agenda.txt`}
              >
                <ArrowDownToLine size={16} /> Download Agenda
              </a>
              <button className="button button-outline" type="button">
                Ask a Question
              </button>
              <button className="button button-outline" type="button">
                Translate via AI
              </button>
            </div>
            <p>
              {conference.name} | {conference.venue}
            </p>
            {hasAccess && playableLink && conference.status !== "Upcoming" && (
              <a
                className="button button-outline"
                href={session.videoUrl || conference.accessLink}
                target="_blank"
                rel="noreferrer"
              >
                Open Video in New Tab <ArrowRight size={15} />
              </a>
            )}
          </div>
        </article>
      ) : (
        <div className="empty-note">
          This conference session could not be found.
        </div>
      )}
    </MemberPageFrame>
  );
}

export function FacultyDirectory() {
  const { faculty, videos } = useCatalog();
  const [query, setQuery] = useState("");
  const results = useMemo(
    () =>
      faculty.filter((item) =>
        `${item.name} ${item.speciality} ${item.institute}`
          .toLowerCase()
          .includes(query.toLowerCase()),
      ),
    [faculty, query],
  );
  return (
    <PublicMemberPageFrame
      title="Meet the faculty"
      intro="Learn from specialists sharing experience from the front line."
      active="faculty"
    >
      <div className="directory-search">
        <Search />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search faculty by name, speciality, or hospital"
        />
      </div>
      <div className="faculty-directory">
        {results.map((person) => (
          <FacultyCard
            key={person.id}
            faculty={person}
            count={
              videos.filter((video) => video.facultyId === person.id).length
            }
          />
        ))}
      </div>
      {results.length === 0 && (
        <div className="empty-note">No faculty match that search.</div>
      )}
    </PublicMemberPageFrame>
  );
}

export function FacultyDetail() {
  const { id } = useParams<{ id: string }>();
  const { faculty, videos } = useCatalog();
  const { member } = useMemberSession(false);
  const purchased = usePurchasedLearning(member?.email);
  const person = faculty.find((item) => item.id === Number(id));
  const list = videos.filter((video) => video.facultyId === Number(id));
  return (
    <PublicMemberPageFrame
      title={person?.name || "Faculty profile"}
      intro={
        person
          ? `${person.speciality} · ${person.institute}`
          : "Faculty profile"
      }
      active="faculty"
    >
      <Link href="/member/faculty" className="back-to">
        All faculty
      </Link>
      {person && (
        <>
          <div className="faculty-profile">
            <span className="faculty-avatar large">
              {person.name
                .replace("Dr. ", "")
                .split(" ")
                .map((part) => part[0])
                .slice(0, 2)
                .join("")}
            </span>
            <div>
              <span className="eyebrow">{person.speciality}</span>
              <h2>{person.name}</h2>
              <p>{person.institute}</p>
            </div>
            <span className="faculty-video-count">
              <Video />
              {list.length} videos
            </span>
          </div>
          <section className="member-section">
            <SectionHeading title="Faculty videos" />
            <div className="learning-grid">
              {list.map((video) => (
                <VideoCard
                  key={video.id}
                  video={video}
                  faculty={person}
                  purchased={purchased.videoIds.includes(video.id)}
                />
              ))}
            </div>
            {list.length === 0 && (
              <div className="empty-note">
                This faculty member has not published a video yet.
              </div>
            )}
          </section>
        </>
      )}
    </PublicMemberPageFrame>
  );
}

export function FacultyVideosPage() {
  const { faculty, videos } = useCatalog();
  const { member } = useMemberSession(false);
  const purchased = usePurchasedLearning(member?.email);
  const catalogVideos = featuredFacultyVideos(videos, faculty);
  return (
    <PublicMemberPageFrame
      title="Faculty Videos"
      intro="Watch free sessions or unlock paid videos from our expert faculty."
      active="learning"
    >
      <section className="member-section">
        <SectionHeading title="All Faculty Videos" />
        <div className="learning-grid">
          {catalogVideos.map((video) => (
            <VideoCard
              key={video.id}
              video={video}
              faculty={videoFaculty(video, faculty)}
              purchased={purchased.videoIds.includes(video.id)}
            />
          ))}
        </div>
      </section>
    </PublicMemberPageFrame>
  );
}

export function DemoCheckoutPage() {
  const { type, id } = useParams<{ type: string; id: string }>();
  const router = useRouter();
  const { conferences, faculty, videos } = useCatalog();
  const { member } = useMemberGuard();
  const itemId = Number(id);
  const video =
    type === "video"
      ? videos.find((entry) => entry.id === itemId) ||
        featuredFacultyVideos(videos, faculty).find(
          (entry) => entry.id === itemId,
        )
      : undefined;
  const conference =
    type === "conference"
      ? conferences.find((entry) => entry.id === itemId) ||
        featuredConferences(conferences).find((entry) => entry.id === itemId)
      : undefined;
  const title = video?.title || conference?.name;
  const amount = video?.amount || conference?.amount;
  const speaker = video ? videoFaculty(video, faculty) : undefined;

  function simulatePayment() {
    if (!member || !title || !amount) return;
    const current = readDemoLearning(member.email);
    const next: LearningEntitlements = video
      ? {
          ...current,
          videoIds: Array.from(new Set([...current.videoIds, video.id])),
        }
      : {
          ...current,
          conferenceIds: Array.from(
            new Set([...current.conferenceIds, conference!.id]),
          ),
        };
    localStorage.setItem(demoLearningKey(member.email), JSON.stringify(next));
    router.push(
      video
        ? `/member/videos/${video.id}`
        : `/member/conferences/${conference!.id}`,
    );
  }

  if (!member) return <MemberPageSkeleton />;
  return (
    <MemberPageFrame
      title="Checkout"
      intro="Review your item before continuing."
      active="learning"
    >
      <Link
        href={
          speaker
            ? `/member/faculty/${speaker.id}`
            : video
              ? "/member/videos"
              : "/member/conferences"
        }
        className="back-to"
      >
        ← Back
      </Link>
      {title && amount && (video || conference) ? (
        <section className="demo-checkout-card">
          <div className="demo-checkout-heading">
            <span className="eyebrow">DEMO CHECKOUT</span>
            <h2>Complete Your Purchase</h2>
            <p>This is a sample checkout. No real payment will be taken.</p>
          </div>
          <div className="demo-checkout-item">
            <div>
              <span>{video ? "Faculty Video" : "Conference"}</span>
              <h3>{title}</h3>
              {speaker && (
                <p>
                  {speaker.name} · {video?.speciality}
                </p>
              )}
              {conference && (
                <p>
                  {conference.status} · {conference.venue}
                </p>
              )}
            </div>
            <strong>{amount}</strong>
          </div>
          <div className="demo-checkout-note">
            <strong>Demo payment mode</strong>
            <span>
              Completing this step unlocks the item and adds it to My Learning.
              A payment API can replace this flow later.
            </span>
          </div>
          <button
            className="button button-primary demo-checkout-submit"
            type="button"
            onClick={simulatePayment}
          >
            Complete Demo Payment <ArrowRight size={16} />
          </button>
        </section>
      ) : (
        <div className="empty-note">This paid item could not be found.</div>
      )}
    </MemberPageFrame>
  );
}

export function LearningPage() {
  const { faculty, videos } = useCatalog();
  const { member } = useMemberGuard();
  const purchased = usePurchasedLearning(member?.email);
  const { registrations, loading, error } =
    useConfirmedConferenceRegistrations(member);
  const learningVideos = featuredFacultyVideos(videos, faculty).filter(
    (video) => purchased.videoIds.includes(video.id),
  );
  const hasLearning = registrations.length > 0 || learningVideos.length > 0;
  return (
    <MemberPageFrame
      title="My learning"
      intro="Your confirmed conference registrations and hall-wise videos."
      active="learning"
    >
      {loading ? (
        <section className="member-section">
          <SectionHeading title="Registered conferences" />
          <ConferenceGridSkeleton />
        </section>
      ) : (
        <>
          {error && (
            <div className="empty-note" role="alert">
              {error}
            </div>
          )}
          {!error && registrations.length > 0 && (
            <section className="member-section">
              <SectionHeading title="Registered conferences" />
              <div className="conference-grid">
                {registrations.map((registration) => (
                  <ConferenceCard
                    key={registration._id}
                    conference={conferenceCardFromRegistration(registration)}
                    registrationState="registered"
                    href={registeredConferenceHref(registration)}
                  />
                ))}
              </div>
            </section>
          )}
          {learningVideos.length > 0 && (
            <section className="member-section">
              <SectionHeading title="Purchased faculty videos" />
              <div className="learning-grid">
                {learningVideos.map((video) => (
                  <VideoCard
                    key={video.id}
                    video={video}
                    faculty={videoFaculty(video, faculty)}
                    purchased
                  />
                ))}
              </div>
            </section>
          )}
          {!error && !hasLearning && (
            <div className="empty-note">
              Confirm a free, restricted, or successfully paid conference to see
              it in My Learning.
            </div>
          )}
        </>
      )}
    </MemberPageFrame>
  );
}

function conferenceCardFromRegistration(
  registration: ConferenceRegistration,
): ConferenceCardItem {
  const conference =
    typeof registration.conferenceId === "object"
      ? registration.conferenceId
      : null;
  const startDateTime = conference?.startDateTime;
  const endDateTime = conference?.endDateTime;
  const id = conference?._id || conferenceIdFromRegistration(registration);

  return {
    id,
    apiId: id,
    slug: conference?.slug,
    name: conference?.conferenceName || "Registered Conference",
    start: formatDateTime(startDateTime) || "Date to be announced",
    end: formatDateTime(endDateTime) || undefined,
    venue: conference?.venue || "Venue to be announced",
    banner: conference?.banner || conference?.image || undefined,
    category: conference?.category || undefined,
    speciality: undefined,
    amount:
      conference?.amount == null
        ? registration.amount == null
          ? "Free"
          : `INR ${registration.amount}`
        : `INR ${conference.amount}`,
    type: conference?.conferenceType || registration.conferenceType,
    status: conference?.status || conference?.dynamicStatus || "Unknown",
    attendees: 0,
  };
}

function registeredConferenceHref(registration: ConferenceRegistration) {
  const conference =
    typeof registration.conferenceId === "object"
      ? registration.conferenceId
      : null;
  return conference?.slug
    ? `/member/learning/conferences/${encodeURIComponent(conference.slug)}`
    : "/member/conferences?status=Past";
}

export function ProfilePage() {
  const { member, setMember, ready } = useMemberGuard();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [imageAction, setImageAction] = useState<"upload" | null>(null);
  const [imagePreview, setImagePreview] = useState("");
  const [specialityOptions, setSpecialityOptions] = useState<
    { value: string; label: string }[]
  >([]);
  const [specialitiesLoading, setSpecialitiesLoading] = useState(true);
  const [specialitiesError, setSpecialitiesError] = useState("");
  const imageInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    userApi<{ data?: { _id?: string; specialityName?: string }[] }>(
      "/specialities",
    )
      .then((result) => {
        if (!active || !Array.isArray(result.data)) return;
        setSpecialityOptions(
          result.data.flatMap((item) =>
            item._id && item.specialityName
              ? [{ value: item._id, label: item.specialityName }]
              : [],
          ),
        );
      })
      .catch((cause) => {
        if (active) {
          setSpecialitiesError(
            cause instanceof Error
              ? cause.message
              : "Could not load speciality options.",
          );
        }
      })
      .finally(() => {
        if (active) setSpecialitiesLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!imagePreview) return;
    return () => URL.revokeObjectURL(imagePreview);
  }, [imagePreview]);

  const profileMember = member;
  if (!ready || !profileMember) return <MemberPageSkeleton cards={false} />;

  function saveMember(nextMember: Member) {
    setMember(nextMember);
  }

  async function updateProfile(event: FormEvent<HTMLFormElement>) {
    if (!profileMember) return;
    event.preventDefault();
    setBusy(true);
    const formData = new FormData(event.currentTarget);
    const body = {
      fullName: String(formData.get("fullName") || "").trim(),
      mobile: String(formData.get("mobile") || "").replace(/\D/g, ""),
      affiliation: String(formData.get("affiliation") || "").trim(),
      specialityId: String(formData.get("specialityId") || ""),
    };
    try {
      const result = await userApi<AuthResult>(
        "/auth/profile",
        {
          method: "PATCH",
          body: JSON.stringify(body),
        },
        true,
      );
      if (result.success !== true)
        throw new Error(result.message || "Could not update your profile.");
      const updatedUser = userFrom(result);
      const responseMember = updatedUser ? memberFromUser(updatedUser) : null;
      const selectedSpeciality = specialityOptions.find(
        (option) => option.value === body.specialityId,
      )?.label;
      saveMember({
        ...profileMember,
        name: responseMember?.name || body.fullName,
        mobile: responseMember?.mobile || body.mobile,
        institute: responseMember?.institute || body.affiliation,
        specialityId: responseMember?.specialityId || body.specialityId,
        speciality:
          responseMember?.speciality ||
          selectedSpeciality ||
          profileMember.speciality,
        profileImage: profileMember.profileImage,
      });
      saveMember(memberFromUser(await currentUser()));
      notifySuccess(result.message || "Profile updated successfully.");
    } catch (cause) {
      notifyError(cause);
    } finally {
      setBusy(false);
    }
  }

  async function uploadProfileImage(image: File) {
    if (!profileMember || busy) return;
    setBusy(true);
    setImageAction("upload");
    const formData = new FormData();
    formData.set("profileImage", image);
    try {
      const result = await userApi<AuthResult>(
        "/auth/profile-image",
        {
          method: "PUT",
          body: formData,
        },
        true,
      );
      if (result.success !== true)
        throw new Error(
          result.message || "Could not upload your profile image.",
        );
      const data =
        result.data && typeof result.data === "object"
          ? (result.data as Record<string, unknown>)
          : {};
      if (typeof data.profileImage !== "string" || !data.profileImage) {
        throw new Error(
          "The upload response did not include the profile image URL.",
        );
      }
      saveMember({ ...profileMember, profileImage: data.profileImage });
      setImagePreview("");
      if (imageInputRef.current) imageInputRef.current.value = "";
      notifySuccess(result.message || "Profile image updated successfully.");
    } catch (cause) {
      notifyError(cause);
      setImagePreview("");
    } finally {
      setImageAction(null);
      setBusy(false);
    }
  }

  async function logout(allDevices = false) {
    setBusy(true);
    let successMessage = "";
    try {
      const result = await userApi<AuthResult>(
        allDevices ? "/auth/logout-all" : "/auth/logout",
        { method: "POST" },
        true,
        {
          refreshOnUnauthorized: false,
          unauthorizedFallback:
            "The server could not confirm sign out. You have been signed out on this device.",
        },
      );
      if (result.success === false)
        throw new Error(result.message || "Could not log out.");
      successMessage = result.message || "You are signed out.";
    } catch (cause) {
      notifyError(cause);
    } finally {
      saveAccessToken(null);
      setMember(null);
      router.replace("/login");
      setBusy(false);
    }
    if (successMessage) notifySuccess(successMessage);
  }
  return (
    <MemberPageFrame
      title="My profile"
      intro="Keep your details and speciality up to date."
      active="profile"
    >
      <form
        className="profile-form"
        aria-busy={busy}
        onSubmit={(event) => void updateProfile(event)}
      >
        <div className="profile-image-editor">
          <MemberAvatar
            name={member.name}
            src={imagePreview || member.profileImage}
            size={88}
            className="profile-image-preview"
            alt="Profile image"
          />
          <div className="profile-image-actions">
            <strong>Profile image</strong>
            <input
              ref={imageInputRef}
              className="profile-image-input"
              type="file"
              accept="image/*"
              disabled={busy}
              onChange={(event) => {
                const file = event.currentTarget.files?.[0] || null;
                if (!file) return;
                event.currentTarget.value = "";
                setImagePreview(URL.createObjectURL(file));
                void uploadProfileImage(file);
              }}
            />
            <button
              type="button"
              className="profile-image-button"
              onClick={() => imageInputRef.current?.click()}
              disabled={busy}
            >
              Choose image
            </button>
            {imageAction === "upload" && (
              <span role="status" aria-live="polite">
                Uploading image…
              </span>
            )}
          </div>
        </div>
        <label>
          Full Name*
          <input
            name="fullName"
            defaultValue={member.name}
            minLength={2}
            maxLength={100}
            required
          />
        </label>
        <label>
          Email ID
          <input type="email" value={member.email} readOnly disabled />
        </label>
        <div className="form-pair">
          <label>
            Phone Code
            <input value={member.phoneCode || "+91"} readOnly disabled />
          </label>
          <label>
            Mobile Number
            <input
              name="mobile"
              type="tel"
              inputMode="numeric"
              pattern="[6-9][0-9]{9}"
              maxLength={10}
              defaultValue={member.mobile}
              required
            />
          </label>
        </div>
        <label>
          Hospital / Medical College / Institute Name*
          <input
            name="affiliation"
            defaultValue={member.institute}
            minLength={2}
            maxLength={300}
            required
          />
        </label>
        <label>
          Speciality*
          {specialitiesLoading ? (
            <Skeleton
              className="profile-input-skeleton"
              role="status"
              aria-label="Loading specialities"
            />
          ) : (
            <FormDropdown
              name="specialityId"
              defaultValue={member.specialityId || ""}
              required
              options={
                specialityOptions.some(
                  (option) => option.value === member.specialityId,
                )
                  ? specialityOptions
                  : [
                      {
                        value: member.specialityId || "",
                        label: member.speciality || "Current speciality",
                      },
                      ...specialityOptions,
                    ]
              }
            />
          )}
        </label>
        {specialitiesError && (
          <p className="form-error" role="status">
            {specialitiesError} Your current speciality remains selected.
          </p>
        )}
        <button type="submit" className="button button-primary" disabled={busy}>
          {busy ? "Saving…" : "Save profile"}
        </button>
        <button
          type="button"
          className="logout-button"
          onClick={() => void logout(false)}
          disabled={busy}
        >
          Log out
        </button>
        <button
          type="button"
          className="logout-button"
          onClick={() => void logout(true)}
          disabled={busy}
        >
          Log out all devices
        </button>
      </form>
    </MemberPageFrame>
  );
}
