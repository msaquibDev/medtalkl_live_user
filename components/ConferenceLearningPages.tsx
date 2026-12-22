"use client";

import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, ArrowRight, Play, Video } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  HallGridSkeleton,
  VideoPlayerSkeleton,
} from "@/components/MemberLoadingSkeletons";
import { MemberPageFrame, SectionHeading, useMemberGuard } from "@/components/MemberComponents";
import {
  fetchRegisteredConferenceDetails,
  type RegisteredConferenceDetails,
} from "@/lib/conference-content";
import { isDirectVideoUrl, isHlsStreamUrl, isHttpStreamUrl, videoEmbedUrl } from "@/lib/video-urls";

type LoadState<T> = {
  key: string;
  value: T | null;
  loading: boolean;
  error: string;
};

function useRegisteredDetails(conferenceSlug: string) {
  const { member, ready } = useMemberGuard();
  const [state, setState] = useState<LoadState<RegisteredConferenceDetails>>({
    key: "",
    value: null,
    loading: true,
    error: "",
  });
  const key = `${member?.id || ""}:${conferenceSlug}`;

  useEffect(() => {
    if (!ready || !member || !conferenceSlug) return;
    let active = true;
    fetchRegisteredConferenceDetails(conferenceSlug)
      .then((details) => {
        if (active) setState({ key, value: details, loading: false, error: "" });
      })
      .catch((cause) => {
        if (active) {
          setState({
            key,
            value: null,
            loading: false,
            error: cause instanceof Error ? cause.message : "Could not load registered conference details.",
          });
        }
      });
    return () => {
      active = false;
    };
  }, [conferenceSlug, key, member, ready]);

  return {
    details: state.key === key ? state.value : null,
    loading: !ready || !member || state.key !== key || state.loading,
    error: state.key === key ? state.error : "",
  };
}

function hasConfirmedAccess(details: RegisteredConferenceDetails) {
  if (details.registration.registrationStatus !== "Confirmed") return false;
  if (details.registration.conferenceType === "Paid") {
    return details.registration.paymentStatus === "Success";
  }
  return details.registration.paymentStatus === "NotRequired";
}

function conferenceName(details: RegisteredConferenceDetails | null) {
  return details?.conference.conferenceName || "Conference";
}

export function RegisteredConferencePage() {
  const { conferenceId: conferenceSlug } = useParams<{ conferenceId: string }>();
  const { details, loading, error } = useRegisteredDetails(conferenceSlug);
  const allowed = !!details && hasConfirmedAccess(details);
  const conference = details?.conference;
  const halls = details?.halls.filter((hall) => hall.status === "Active" && Boolean(hall.slug)) || [];

  return (
    <MemberPageFrame
      title={conference?.conferenceName || "Conference"}
      intro="Explore the halls and available conference streams."
      active="learning"
    >
      <Link href="/member/learning" className="back-to">
        <ArrowLeft size={16} /> Back to My Learning
      </Link>
      {loading ? (
        <div className="conference-learning-content">
          <div className="conference-learning-banner-skeleton" />
          <HallGridSkeleton />
        </div>
      ) : error ? (
        <div className="empty-note" role="alert">{error}</div>
      ) : !details || !allowed ? (
        <div className="empty-note" role="alert">
          A confirmed registration is required to access this conference.
        </div>
      ) : (
        <>
          {conference && (
            <article className="conference-learning-banner">
              <div className="conference-learning-banner-image">
                <Image
                  src={conference.banner || conference.image || "/conference-placeholder.svg"}
                  alt={`${conference.conferenceName} banner`}
                  fill
                  sizes="(max-width: 700px) 92vw, 1100px"
                  unoptimized
                />
              </div>
              <div>
                <span className="eyebrow">{conference.conferenceType} CONFERENCE</span>
                <h2>{conference.conferenceName}</h2>
                <p>{conference.venue || "Venue to be announced"}</p>
              </div>
            </article>
          )}
          <section className="member-section">
            <SectionHeading title="Conference halls" />
            {halls.length ? (
              <>
                <p className="conference-learning-note">
                  Each active hall is shown with its available stream from the conference program.
                </p>
                <div className="learning-grid hall-grid">
                  {halls.map((hall) => (
                    <Link
                      className="hall-card"
                      href={`/member/learning/conferences/${encodeURIComponent(conferenceSlug)}/halls/${encodeURIComponent(hall.slug)}`}
                      key={hall._id}
                    >
                      <div className="hall-card-thumbnail">
                        <span className="hall-card-play"><Play size={22} fill="currentColor" /></span>
                        <span className="hall-card-stream"><Video size={15} /> {hall.streamLink ? "Available stream" : "No stream yet"}</span>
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
  const { conferenceId: conferenceSlug, hallId: hallSlug } = useParams<{
    conferenceId: string;
    hallId: string;
  }>();
  const { details, loading, error } = useRegisteredDetails(conferenceSlug);
  const allowed = !!details && hasConfirmedAccess(details);
  const hall = details?.halls.find((item) => item.slug === hallSlug) || null;
  const streamLink = hall?.streamLink?.trim() || "";
  const [failedStream, setFailedStream] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamFailed = failedStream === streamLink && Boolean(streamLink);
  const validStream = isHttpStreamUrl(streamLink);
  const directVideo = validStream && isDirectVideoUrl(streamLink);
  const hlsStream = validStream && isHlsStreamUrl(streamLink);
  const name = conferenceName(details);

  useEffect(() => {
    if (!hlsStream || !streamLink) return;
    const video = videoRef.current;
    if (!video) return;

    if (video.canPlayType("application/vnd.apple.mpegurl")) {
      video.src = streamLink;
      return () => {
        video.removeAttribute("src");
        video.load();
      };
    }

    let active = true;
    let hls: import("hls.js").default | null = null;
    void import("hls.js")
      .then(({ default: Hls }) => {
        if (!active) return;
        if (!Hls.isSupported()) {
          setFailedStream(streamLink);
          return;
        }

        hls = new Hls({ enableWorker: true });
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!data.fatal) return;
          setFailedStream(streamLink);
          hls?.destroy();
          hls = null;
        });
        hls.loadSource(streamLink);
        hls.attachMedia(video);
      })
      .catch(() => {
        if (active) setFailedStream(streamLink);
      });

    return () => {
      active = false;
      hls?.destroy();
      video.removeAttribute("src");
      video.load();
    };
  }, [hlsStream, streamLink]);

  return (
    <MemberPageFrame
      title={hall?.hallName || "Conference video"}
      intro={`${hall?.hallName || "Hall"} · ${name}`}
      active="learning"
    >
      <Link
        href={`/member/learning/conferences/${encodeURIComponent(conferenceSlug)}`}
        className="back-to"
      >
        <ArrowLeft size={16} /> Back to {name} halls
      </Link>
      {loading ? (
        <VideoPlayerSkeleton />
      ) : error ? (
        <div className="empty-note" role="alert">{error}</div>
      ) : !details || !allowed ? (
        <div className="empty-note" role="alert">
          A confirmed registration is required to watch conference videos.
        </div>
      ) : !hall || hall.status !== "Active" ? (
        <div className="empty-note">This hall is no longer available.</div>
      ) : !streamLink ? (
        <div className="empty-note">No stream is currently available for this hall.</div>
      ) : !validStream ? (
        <div className="empty-note" role="alert">This hall has an invalid stream link.</div>
      ) : (
        <section className="member-section">
          <SectionHeading title={`${hall.hallName} video`} />
          <article className="video-detail-card registered-hall-video">
            <div className="video-detail-player">
              {directVideo || hlsStream ? (
                <video
                  ref={videoRef}
                  src={directVideo ? streamLink : undefined}
                  controls
                  playsInline
                  preload="metadata"
                  controlsList="nodownload noremoteplayback"
                  disablePictureInPicture
                  onError={() => setFailedStream(streamLink)}
                  aria-label={`${hall.hallName} conference video`}
                />
              ) : (
                <iframe
                  src={videoEmbedUrl(streamLink)}
                  title={`${hall.hallName} · ${name}`}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  referrerPolicy="strict-origin-when-cross-origin"
                  onError={() => setFailedStream(streamLink)}
                  allowFullScreen
                />
              )}
            </div>
            <div className="video-detail-copy">
              <span className="eyebrow">AVAILABLE CONFERENCE STREAM</span>
              <h2>{hall.hallName}</h2>
              <p>{name}</p>
              {streamFailed && (
                <p className="conference-action-error" role="alert">
                  This stream could not be loaded. Ask the conference organizer to check the stream URL and its playback permissions.
                </p>
              )}
              <p className="conference-learning-note">
                Only confirmed registrations can view this stream.
              </p>
            </div>
          </article>
        </section>
      )}
    </MemberPageFrame>
  );
}
