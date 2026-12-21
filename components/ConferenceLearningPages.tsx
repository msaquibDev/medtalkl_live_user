"use client";

import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, ArrowRight, Play, Video } from "lucide-react";
import { useEffect, useState } from "react";
import {
  HallGridSkeleton,
  VideoPlayerSkeleton,
} from "@/components/MemberLoadingSkeletons";
import { MemberPageFrame, SectionHeading, useMemberGuard } from "@/components/MemberComponents";
import {
  canAccessConferenceRegistration,
  findExistingRegistration,
  type ConferenceRegistration,
} from "@/lib/conference-registration";
import {
  fetchActiveConferenceHalls,
  fetchConferenceHall,
  type ConferenceHall,
} from "@/lib/conference-content";
import { fetchPublicConference, type PublicConference } from "@/lib/public-conferences";
import { isDirectVideoUrl, videoEmbedUrl } from "@/lib/video-urls";

type LoadState<T> = {
  key: string;
  value: T | null;
  loading: boolean;
  error: string;
};

function useRegistration(conferenceId: string) {
  const { member, ready } = useMemberGuard();
  const [state, setState] = useState<LoadState<ConferenceRegistration>>({
    key: "",
    value: null,
    loading: true,
    error: "",
  });
  const key = `${member?.id || ""}:${conferenceId}`;

  useEffect(() => {
    if (!ready || !member) return;
    let active = true;
    findExistingRegistration(conferenceId)
      .then((registration) => {
        if (active) {
          setState({
            key,
            value: registration,
            loading: false,
            error: "",
          });
        }
      })
      .catch((cause) => {
        if (active) {
          setState({
            key,
            value: null,
            loading: false,
            error: cause instanceof Error ? cause.message : "Could not check your registration.",
          });
        }
      });
    return () => {
      active = false;
    };
  }, [conferenceId, key, member, ready]);

  return {
    key,
    value: state.key === key ? state.value : null,
    loading: !ready || !member || state.key !== key || state.loading,
    error: state.key === key ? state.error : "",
  };
}

export function RegisteredConferencePage() {
  const { conferenceId } = useParams<{ conferenceId: string }>();
  const registrationState = useRegistration(conferenceId);
  const [conferenceState, setConferenceState] = useState<LoadState<PublicConference>>({
    key: "",
    value: null,
    loading: true,
    error: "",
  });
  const [hallsState, setHallsState] = useState<LoadState<ConferenceHall[]>>({
    key: "",
    value: null,
    loading: true,
    error: "",
  });
  const allowed =
    !!registrationState.value &&
    canAccessConferenceRegistration(registrationState.value);

  useEffect(() => {
    let active = true;
    fetchPublicConference(conferenceId)
      .then((conference) => {
        if (active) setConferenceState({ key: conferenceId, value: conference, loading: false, error: "" });
      })
      .catch((cause) => {
        if (active) {
          setConferenceState({
            key: conferenceId,
            value: null,
            loading: false,
            error: cause instanceof Error ? cause.message : "Could not load this conference.",
          });
        }
      });
    return () => {
      active = false;
    };
  }, [conferenceId]);
  const conferenceLoading = conferenceState.key !== conferenceId || conferenceState.loading;
  const conferenceError = conferenceState.key === conferenceId ? conferenceState.error : "";
  const conferenceRecord = conferenceState.key === conferenceId ? conferenceState.value : null;

  useEffect(() => {
    if (registrationState.loading || registrationState.error || !allowed) return;
    let active = true;
    fetchActiveConferenceHalls(conferenceId)
      .then((halls) => {
        if (active) {
          setHallsState({
            key: conferenceId,
            value: halls.filter((hall) => hall.status === "Active"),
            loading: false,
            error: "",
          });
        }
      })
      .catch((cause) => {
        if (active) {
          setHallsState({
            key: conferenceId,
            value: null,
            loading: false,
            error: cause instanceof Error ? cause.message : "Could not load conference halls.",
          });
        }
      });
    return () => {
      active = false;
    };
  }, [allowed, conferenceId, registrationState.error, registrationState.loading]);

  const conferenceName =
    conferenceRecord?.conferenceName ||
    (typeof registrationState.value?.conferenceId === "object"
      ? registrationState.value.conferenceId.conferenceName
      : "Conference");

  return (
    <MemberPageFrame
      title={conferenceName || "Conference"}
      intro="Explore the halls and available conference streams."
      active="learning"
    >
      <Link href="/member/learning" className="back-to">
        <ArrowLeft size={16} /> Back to My Learning
      </Link>
      {registrationState.loading || conferenceLoading ? (
        <div className="conference-learning-content">
          <div className="conference-learning-banner-skeleton" />
          <HallGridSkeleton />
        </div>
      ) : registrationState.error ? (
        <div className="empty-note" role="alert">{registrationState.error}</div>
      ) : !allowed ? (
        <div className="empty-note" role="alert">
          A confirmed registration is required to access this conference.
        </div>
      ) : conferenceError ? (
        <div className="empty-note" role="alert">{conferenceError}</div>
      ) : (
        <>
          {conferenceRecord && (
            <article className="conference-learning-banner">
              <div className="conference-learning-banner-image">
                <Image
                  src={conferenceRecord.banner || conferenceRecord.image || "/conference-placeholder.svg"}
                  alt={`${conferenceName} banner`}
                  fill
                  sizes="(max-width: 700px) 92vw, 1100px"
                  unoptimized
                />
              </div>
              <div>
                <span className="eyebrow">{conferenceRecord.conferenceType} CONFERENCE</span>
                <h2>{conferenceName}</h2>
                <p>{conferenceRecord.venue || "Venue to be announced"}</p>
              </div>
            </article>
          )}
          <section className="member-section">
            <SectionHeading title="Conference halls" />
            {hallsState.key !== conferenceId || hallsState.loading ? (
              <HallGridSkeleton />
            ) : hallsState.error ? (
              <div className="empty-note" role="alert">{hallsState.error}</div>
            ) : hallsState.value?.length ? (
              <>
                <p className="conference-learning-note">
                  Each active hall is shown with its available stream from the conference program.
                </p>
                <div className="learning-grid hall-grid">
                  {hallsState.value.map((hall) => (
                    <Link
                      className="hall-card"
                      href={`/member/learning/conferences/${encodeURIComponent(conferenceId)}/halls/${encodeURIComponent(hall._id)}`}
                      key={hall._id}
                    >
                      <div className="hall-card-thumbnail">
                        <span className="hall-card-play"><Play size={22} fill="currentColor" /></span>
                        <span className="hall-card-stream"><Video size={15} /> Available stream</span>
                      </div>
                      <div className="hall-card-copy">
                        <span className="eyebrow">CONFERENCE HALL</span>
                        <h3>{hall.hallName}</h3>
                        <span className="hall-card-action">View video <ArrowRight size={15} /></span>
                      </div>
                    </Link>
                  ))}
                </div>
              </>
            ) : (
              <div className="empty-note">No active halls are available for this conference yet.</div>
            )}
          </section>
        </>
      )}
    </MemberPageFrame>
  );
}

export function RegisteredHallPage() {
  const { conferenceId, hallId } = useParams<{
    conferenceId: string;
    hallId: string;
  }>();
  const registrationState = useRegistration(conferenceId);
  const [hallState, setHallState] = useState<LoadState<ConferenceHall>>({
    key: "",
    value: null,
    loading: true,
    error: "",
  });
  const hallKey = `${conferenceId}/${hallId}`;
  const allowed =
    !!registrationState.value &&
    canAccessConferenceRegistration(registrationState.value);
  const conferenceName =
    typeof registrationState.value?.conferenceId === "object"
      ? registrationState.value.conferenceId.conferenceName || "Conference"
      : "Conference";

  useEffect(() => {
    if (registrationState.loading || registrationState.error || !allowed) return;
    let active = true;
    fetchConferenceHall(conferenceId, hallId)
      .then((hall) => {
        if (active) setHallState({ key: hallKey, value: hall, loading: false, error: "" });
      })
      .catch((cause) => {
        if (active) {
          setHallState({
            key: hallKey,
            value: null,
            loading: false,
            error: cause instanceof Error ? cause.message : "Could not load this hall.",
          });
        }
      });
    return () => {
      active = false;
    };
  }, [allowed, conferenceId, hallId, hallKey, registrationState.error, registrationState.loading]);

  const hallLoading = hallState.key !== hallKey || hallState.loading;
  const hallError = hallState.key === hallKey ? hallState.error : "";
  const hall = hallState.key === hallKey ? hallState.value : null;
  const streamLink = hall?.streamLink || "";
  const directVideo = streamLink ? isDirectVideoUrl(streamLink) : false;

  return (
    <MemberPageFrame
      title={hall?.hallName || "Conference video"}
      intro={`${hall?.hallName || "Hall"} · ${conferenceName}`}
      active="learning"
    >
      <Link
        href={`/member/learning/conferences/${encodeURIComponent(conferenceId)}`}
        className="back-to"
      >
        <ArrowLeft size={16} /> Back to {conferenceName} halls
      </Link>
      {registrationState.loading || hallLoading ? (
        <VideoPlayerSkeleton />
      ) : registrationState.error ? (
        <div className="empty-note" role="alert">{registrationState.error}</div>
      ) : !allowed ? (
        <div className="empty-note" role="alert">
          A confirmed registration is required to watch conference videos.
        </div>
      ) : hallError ? (
        <div className="empty-note" role="alert">{hallError}</div>
      ) : hall && hall.status === "Active" && streamLink ? (
        <section className="member-section">
          <SectionHeading title={`${hall.hallName} video`} />
          <article className="video-detail-card registered-hall-video">
            <div className="video-detail-player">
              {directVideo ? (
                <video
                  src={streamLink}
                  controls
                  playsInline
                  preload="metadata"
                  aria-label={`${hall.hallName} conference video`}
                />
              ) : hall && hall.status === "Active" ? (
                <div className="empty-note">No stream is currently available for this hall.</div>
              ) : (
                <iframe
                  src={videoEmbedUrl(streamLink)}
                  title={`${hall.hallName} · ${conferenceName}`}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                />
              )}
            </div>
            <div className="video-detail-copy">
              <span className="eyebrow">AVAILABLE CONFERENCE STREAM</span>
              <h2>{hall.hallName}</h2>
              <p>{conferenceName}</p>
              <a className="button button-outline" href={streamLink} target="_blank" rel="noreferrer">
                Open stream in new tab <ArrowRight size={15} />
              </a>
            </div>
          </article>
        </section>
      ) : (
        <div className="empty-note">This hall is no longer available.</div>
      )}
    </MemberPageFrame>
  );
}
