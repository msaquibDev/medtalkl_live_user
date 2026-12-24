"use client";

import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  CalendarDays,
  MapPin,
  MessageCircle,
  Play,
  Search,
  Video,
  X,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  HallGridSkeleton,
  VideoPlayerSkeleton,
} from "@/components/MemberLoadingSkeletons";
import {
  MemberPageFrame,
  SectionHeading,
  useMemberGuard,
} from "@/components/MemberComponents";
import {
  fetchRegisteredConferenceDetails,
  type RegisteredConferenceDetails,
} from "@/lib/conference-content";
import { formatDateTime } from "@/lib/date-time";
import {
  fetchMyConferenceHallQuestions,
  submitConferenceHallQuestion,
  type ConferenceHallQuestion,
  type ConferenceHallQuestionsPagination,
} from "@/lib/conference-questions";
import {
  isDirectVideoUrl,
  isHlsStreamUrl,
  isHttpStreamUrl,
  videoEmbedUrl,
} from "@/lib/video-urls";
import { notifyError, notifySuccess } from "@/lib/notifications";
import { Badge } from "@/components/ui/badge";

type LoadState<T> = {
  key: string;
  value: T | null;
  loading: boolean;
  error: string;
};

type QuestionLoadState = {
  key: string;
  questions: ConferenceHallQuestion[];
  pagination?: ConferenceHallQuestionsPagination;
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
        if (active)
          setState({ key, value: details, loading: false, error: "" });
      })
      .catch((cause) => {
        if (active) {
          setState({
            key,
            value: null,
            loading: false,
            error:
              cause instanceof Error
                ? cause.message
                : "Could not load registered conference details.",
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

function questionDateLabel(value: string) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "Date unavailable";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function RegisteredConferencePage() {
  const { conferenceId: conferenceSlug } = useParams<{
    conferenceId: string;
  }>();
  const { details, loading, error } = useRegisteredDetails(conferenceSlug);
  const allowed = !!details && hasConfirmedAccess(details);
  const conference = details?.conference;
  const conferencePoster =
    conference?.banner || conference?.image || "/conference-placeholder.svg";
  const halls =
    details?.halls.filter(
      (hall) => hall.status === "Active" && Boolean(hall.slug),
    ) || [];
  const scheduleStart = formatDateTime(conference?.startDateTime);
  const scheduleEnd = formatDateTime(conference?.endDateTime);
  const schedule =
    scheduleStart && scheduleEnd
      ? `${scheduleStart} - ${scheduleEnd}`
      : scheduleStart || scheduleEnd || "Dates to be announced";
  const speciality =
    conference && typeof conference.specialityId === "object"
      ? conference.specialityId.specialityName
      : undefined;

  return (
    <main className="promo-detail-page public-conference-detail-page registered-conference-page">
      <Link href="/member/learning" className="promo-back-link">
        <ArrowLeft size={17} /> Back to My Learning
      </Link>
      {loading ? (
        <div className="registered-conference-loading">
          <div className="registered-conference-hero-skeleton" />
          <HallGridSkeleton />
        </div>
      ) : error ? (
        <div className="empty-note" role="alert">
          {error}
        </div>
      ) : !details || !allowed ? (
        <div className="empty-note" role="alert">
          A confirmed registration is required to access this conference.
        </div>
      ) : (
        <>
          <section className="promo-detail-hero">
            <Image
              src={conferencePoster}
              alt={`${conference?.conferenceName || "Conference"} banner`}
              fill
              priority
              sizes="(max-width: 700px) calc(100vw - 28px), 1180px"
              unoptimized
            />
          </section>
          <section className="promo-detail-content registered-conference-details">
            <div className="public-conference-about">
              <span className="eyebrow">ABOUT THE CONFERENCE</span>
              <h2>{conference?.conferenceName}</h2>
              <ul className="promo-schedule">
                <li>
                  <CalendarDays />
                  {schedule}
                </li>
              </ul>
              <p className="promo-venue">
                <MapPin />
                {conference?.venue || "Venue to be announced"}
              </p>
              {speciality && <p>{speciality}</p>}
              <div className="promo-detail-tags">
                <Badge variant="outline">
                  {conference?.dynamicStatus || "Schedule unavailable"}
                </Badge>
                {conference?.conferenceType && (
                  <Badge
                    variant={
                      conference.conferenceType === "Paid" ? "secondary" : "outline"
                    }
                  >
                    {conference.conferenceType}
                  </Badge>
                )}
                <Badge variant="default">
                  Registration confirmed
                </Badge>
              </div>
              {conference?.conferenceDetail && (
                <div className="conference-description">
                  <h3>About</h3>
                  <p>{conference.conferenceDetail}</p>
                </div>
              )}
              {conference?.brochureUpload && (
                <div className="promo-agenda-action">
                  <a
                    className="button button-outline"
                    href={conference.brochureUpload}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ArrowDownToLine size={16} /> Download brochure
                  </a>
                </div>
              )}
            </div>
          </section>
          <section className="member-section registered-conference-halls">
            <SectionHeading title="Conference halls" />
            {halls.length ? (
              <>
                <div className="learning-grid hall-grid">
                  {halls.map((hall) => (
                    <Link
                      className="hall-card"
                      href={`/member/learning/conferences/${encodeURIComponent(conferenceSlug)}/halls/${encodeURIComponent(hall.slug)}`}
                      key={hall._id}
                    >
                      <div className="hall-card-thumbnail">
                        <Image
                          src={hall.videoThumbnail?.trim() || conferencePoster}
                          alt=""
                          fill
                          sizes="(max-width: 700px) 50vw, 320px"
                          unoptimized
                        />
                        <span
                          className="hall-card-thumbnail-shade"
                          aria-hidden="true"
                        />
                        <span className="hall-card-play">
                          <Play size={22} fill="currentColor" />
                        </span>
                        <span className="hall-card-stream">
                          <Video size={15} />{" "}
                          {hall.streamLink
                            ? "Available stream"
                            : "No stream yet"}
                        </span>
                      </div>
                      <div className="hall-card-copy">
                        <span className="eyebrow">CONFERENCE HALL</span>
                        <h3>{hall.hallName}</h3>
                        <span className="hall-card-action">
                          View video <ArrowRight size={15} />
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              </>
            ) : (
              <div className="empty-note">
                No active halls are available for this conference yet.
              </div>
            )}
          </section>
        </>
      )}
    </main>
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
  const [startedStream, setStartedStream] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const questionSubmitLock = useRef(false);
  const [questionDialogOpen, setQuestionDialogOpen] = useState(false);
  const [questionDraft, setQuestionDraft] = useState("");
  const [questionDraftError, setQuestionDraftError] = useState("");
  const [questionSubmitting, setQuestionSubmitting] = useState(false);
  const [questionSearchInput, setQuestionSearchInput] = useState("");
  const [questionSearch, setQuestionSearch] = useState("");
  const [questionPage, setQuestionPage] = useState(1);
  const [questionLimit, setQuestionLimit] = useState(10);
  const [questionRefresh, setQuestionRefresh] = useState(0);
  const [questionResult, setQuestionResult] = useState<QuestionLoadState>({
    key: "",
    questions: [],
    loading: true,
    error: "",
  });
  const streamStarted = startedStream === streamLink && Boolean(streamLink);
  const streamFailed = failedStream === streamLink && Boolean(streamLink);
  const validStream = isHttpStreamUrl(streamLink);
  const directVideo = validStream && isDirectVideoUrl(streamLink);
  const hlsStream = validStream && isHlsStreamUrl(streamLink);
  const name = conferenceName(details);
  const poster =
    hall?.videoThumbnail?.trim() ||
    details?.conference.banner ||
    details?.conference.image ||
    "/conference-placeholder.svg";
  const canReadQuestions =
    !!details &&
    allowed &&
    details.conference.dynamicStatus === "Live" &&
    !!hall &&
    hall.status === "Active";
  const questionQueryKey = `${conferenceSlug}:${hallSlug}:${questionPage}:${questionLimit}:${questionSearch}:${questionRefresh}`;
  const currentQuestions =
    questionResult.key === questionQueryKey ? questionResult.questions : [];
  const questionPagination =
    questionResult.key === questionQueryKey
      ? questionResult.pagination
      : undefined;
  const questionsLoading =
    canReadQuestions &&
    (questionResult.key !== questionQueryKey || questionResult.loading);
  const questionsError =
    questionResult.key === questionQueryKey ? questionResult.error : "";
  const questionTotalPages = Math.max(1, questionPagination?.totalPages || 1);
  const questionHasPrevious =
    questionPagination?.hasPreviousPage ?? questionPage > 1;
  const questionHasNext =
    questionPagination?.hasNextPage ?? questionPage < questionTotalPages;

  useEffect(() => {
    if (!hlsStream || !streamLink || !streamStarted) return;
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
  }, [hlsStream, streamLink, streamStarted]);

  useEffect(() => {
    if (!canReadQuestions) return;
    let active = true;
    fetchMyConferenceHallQuestions({
      conferenceSlug,
      hallSlug,
      page: questionPage,
      limit: questionLimit,
      search: questionSearch,
      sortBy: "createdAt",
      order: "desc",
    })
      .then(({ questions, pagination }) => {
        if (active) {
          setQuestionResult({
            key: questionQueryKey,
            questions,
            pagination,
            loading: false,
            error: "",
          });
        }
      })
      .catch((cause) => {
        if (active) {
          setQuestionResult({
            key: questionQueryKey,
            questions: [],
            loading: false,
            error:
              cause instanceof Error
                ? cause.message
                : "Could not load your questions.",
          });
        }
      });
    return () => {
      active = false;
    };
  }, [
    canReadQuestions,
    conferenceSlug,
    hallSlug,
    questionLimit,
    questionPage,
    questionQueryKey,
    questionRefresh,
    questionSearch,
  ]);

  async function handleQuestionSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (questionSubmitLock.current) return;
    if (!details || !allowed || details.conference.dynamicStatus !== "Live") {
      notifyError(
        "Questions can only be submitted during a live conference with confirmed registration.",
      );
      return;
    }
    const question = questionDraft.trim();
    if (!question) {
      setQuestionDraftError("Enter your question before submitting.");
      return;
    }
    if (question.length < 3) {
      setQuestionDraftError("Your question must be at least 3 characters.");
      return;
    }
    if (question.length > 2000) {
      setQuestionDraftError("Your question must be 2,000 characters or fewer.");
      return;
    }

    questionSubmitLock.current = true;
    setQuestionSubmitting(true);
    setQuestionDraftError("");
    try {
      const response = await submitConferenceHallQuestion(
        conferenceSlug,
        hallSlug,
        question,
      );
      setQuestionDialogOpen(false);
      setQuestionDraft("");
      setQuestionSearch("");
      setQuestionSearchInput("");
      setQuestionPage(1);
      notifySuccess(response.message || "Your question was submitted.");
      setQuestionRefresh((value) => value + 1);
    } catch (cause) {
      notifyError(cause);
    } finally {
      questionSubmitLock.current = false;
      setQuestionSubmitting(false);
    }
  }

  function handleQuestionSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setQuestionPage(1);
    setQuestionSearch(questionSearchInput.trim());
    setQuestionRefresh((value) => value + 1);
  }

  function openQuestionDialog() {
    setQuestionDraft("");
    setQuestionDraftError("");
    setQuestionDialogOpen(true);
  }

  return (
    <MemberPageFrame
      title={hall?.hallName || "Conference video"}
      intro={`${hall?.hallName || "Hall"} · ${name}`}
      active="learning"
    >
      <Link
        href={`/member/learning/conferences/${encodeURIComponent(conferenceSlug)}`}
        className="promo-back-link"
      >
        <ArrowLeft size={17} /> Back to {name} halls
      </Link>
      {loading ? (
        <VideoPlayerSkeleton />
      ) : error ? (
        <div className="empty-note" role="alert">
          {error}
        </div>
      ) : !details || !allowed ? (
        <div className="empty-note" role="alert">
          A confirmed registration is required to watch conference videos.
        </div>
      ) : !hall || hall.status !== "Active" ? (
        <div className="empty-note">This hall is no longer available.</div>
      ) : (
        <section className="member-section">
          {!streamLink ? (
            <div className="empty-note">
              No stream is currently available for this hall.
            </div>
          ) : !validStream ? (
            <div className="empty-note" role="alert">
              This hall has an invalid stream link.
            </div>
          ) : (
            <article className="video-detail-card registered-hall-video">
              <div className="video-detail-player">
                {!streamStarted ? (
                  <button
                    className="registered-video-thumbnail"
                    type="button"
                    onClick={() => setStartedStream(streamLink)}
                    aria-label={`Play ${hall.hallName}`}
                  >
                    <Image
                      src={poster}
                      alt=""
                      fill
                      sizes="(max-width: 760px) 100vw, 1000px"
                      unoptimized
                    />
                    <span
                      className="registered-video-thumbnail-shade"
                      aria-hidden="true"
                    />
                    <span className="registered-video-thumbnail-play">
                      <Play size={27} fill="currentColor" />
                    </span>
                    <span className="registered-video-thumbnail-label">
                      Play conference video
                    </span>
                  </button>
                ) : directVideo || hlsStream ? (
                  <video
                    ref={videoRef}
                    src={directVideo ? streamLink : undefined}
                    controls
                    playsInline
                    autoPlay
                    preload="metadata"
                    controlsList="nodownload noremoteplayback"
                    disablePictureInPicture
                    onError={() => setFailedStream(streamLink)}
                    aria-label={`${hall.hallName} conference video`}
                  />
                ) : (
                  <iframe
                    src={videoEmbedUrl(streamLink, true)}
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
                <p>{name}</p>
                <div className="registered-hall-actions">
                  {details.conference.brochureUpload ? (
                    <a
                      className="button button-outline"
                      href={details.conference.brochureUpload}
                      target="_blank"
                      rel="noreferrer"
                      download
                    >
                      <ArrowDownToLine size={17} /> Download agenda
                    </a>
                  ) : (
                    <button
                      className="button button-outline"
                      type="button"
                      disabled
                    >
                      <ArrowDownToLine size={17} /> Agenda unavailable
                    </button>
                  )}
                  {details.conference.dynamicStatus === "Live" && (
                    <button
                      className="button button-primary registered-question-button"
                      type="button"
                      onClick={openQuestionDialog}
                    >
                      <MessageCircle size={17} /> Ask a question
                    </button>
                  )}
                </div>
                {streamFailed && (
                  <p className="conference-action-error" role="alert">
                    This stream could not be loaded. Ask the conference
                    organizer to check the stream URL and its playback
                    permissions.
                  </p>
                )}
              </div>
            </article>
          )}
          {details.conference.dynamicStatus === "Live" && (
            <section
              className="registered-questions"
              aria-labelledby="registered-questions-title"
            >
              <div className="registered-questions-heading">
                <div>
                  <span className="eyebrow">QUESTIONS FOR THIS HALL</span>
                  <h2 id="registered-questions-title">Your questions</h2>
                </div>
                {details.conference.dynamicStatus === "Live" &&
                  (!streamLink || !validStream) && (
                    <button
                      className="button button-primary registered-question-button"
                      type="button"
                      onClick={openQuestionDialog}
                    >
                      <MessageCircle size={17} /> Ask a question
                    </button>
                  )}
              </div>
              <form
                className="registered-question-search"
                onSubmit={handleQuestionSearch}
              >
                <div className="registered-question-search-field">
                  <Search size={17} aria-hidden="true" />
                  <input
                    type="search"
                    value={questionSearchInput}
                    onChange={(event) =>
                      setQuestionSearchInput(event.target.value)
                    }
                    placeholder="Search your questions"
                    aria-label="Search your submitted questions"
                  />
                  {questionSearchInput && (
                    <button
                      type="button"
                      aria-label="Clear question search"
                      onClick={() => {
                        setQuestionSearchInput("");
                        setQuestionSearch("");
                        setQuestionPage(1);
                      }}
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>
                <label className="registered-question-limit">
                  Per page
                  <select
                    value={questionLimit}
                    onChange={(event) => {
                      setQuestionLimit(Number(event.target.value));
                      setQuestionPage(1);
                    }}
                  >
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                    <option value={50}>50</option>
                  </select>
                </label>
                <button className="button button-outline" type="submit">
                  Search
                </button>
              </form>
              {questionsLoading ? (
                <p className="registered-questions-state" role="status">
                  Loading your questions...
                </p>
              ) : questionsError ? (
                <p className="conference-action-error" role="alert">
                  {questionsError}
                </p>
              ) : currentQuestions.length ? (
                <>
                  <ul className="registered-question-list">
                    {currentQuestions.map((question, index) => (
                      <li
                        key={
                          question._id ||
                          `${question.createdAt || "question"}-${index}`
                        }
                      >
                        <p>{question.question}</p>
                        {question.createdAt && (
                          <time dateTime={question.createdAt}>
                            {questionDateLabel(question.createdAt)}
                          </time>
                        )}
                      </li>
                    ))}
                  </ul>
                  <div className="registered-question-pagination">
                    <span>
                      Page {questionPagination?.page || questionPage} of{" "}
                      {questionTotalPages}
                      {typeof questionPagination?.total === "number" &&
                        ` · ${questionPagination.total} total`}
                    </span>
                    <div>
                      <button
                        className="button button-outline"
                        type="button"
                        disabled={!questionHasPrevious || questionsLoading}
                        onClick={() =>
                          setQuestionPage((page) => Math.max(1, page - 1))
                        }
                      >
                        Previous
                      </button>
                      <button
                        className="button button-outline"
                        type="button"
                        disabled={!questionHasNext || questionsLoading}
                        onClick={() => setQuestionPage((page) => page + 1)}
                      >
                        Next
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <p className="registered-questions-state">
                  {questionSearch
                    ? "No submitted questions match your search."
                    : "You have not submitted a question for this hall yet."}
                </p>
              )}
            </section>
          )}
          {questionDialogOpen &&
            details.conference.dynamicStatus === "Live" && (
              <div className="conference-question-overlay">
                <section
                  className="conference-question-dialog"
                  role="dialog"
                  aria-modal="true"
                  aria-labelledby="conference-question-title"
                  aria-describedby="conference-question-help"
                >
                  <div className="conference-question-dialog-heading">
                    <div>
                      <span className="eyebrow">{hall.hallName}</span>
                      <h2 id="conference-question-title">Ask a question</h2>
                    </div>
                    <button
                      type="button"
                      className="conference-question-close"
                      aria-label="Close question dialog"
                      disabled={questionSubmitting}
                      onClick={() => {
                        setQuestionDialogOpen(false);
                        setQuestionDraft("");
                        setQuestionDraftError("");
                      }}
                    >
                      <X size={19} />
                    </button>
                  </div>
                  <form onSubmit={handleQuestionSubmit}>
                    <textarea
                      id="conference-question-text"
                      value={questionDraft}
                      onChange={(event) => {
                        setQuestionDraft(event.target.value);
                        setQuestionDraftError("");
                      }}
                      placeholder="Type your question here..."
                      maxLength={2000}
                      rows={6}
                      autoFocus
                      disabled={questionSubmitting}
                    />
                    <div className="conference-question-form-meta">
                      {questionDraftError ? (
                        <span className="conference-action-error" role="alert">
                          {questionDraftError}
                        </span>
                      ) : (
                        <span>Be clear and concise.</span>
                      )}
                      <span>{questionDraft.length}/2000</span>
                    </div>
                    <div className="conference-question-dialog-actions">
                      <button
                        className="button button-outline"
                        type="button"
                        disabled={questionSubmitting}
                        onClick={() => {
                          setQuestionDialogOpen(false);
                          setQuestionDraft("");
                          setQuestionDraftError("");
                        }}
                      >
                        Cancel
                      </button>
                      <button
                        className="button button-primary"
                        type="submit"
                        disabled={questionSubmitting}
                      >
                        {questionSubmitting
                          ? "Submitting..."
                          : "Submit question"}
                      </button>
                    </div>
                  </form>
                </section>
              </div>
            )}
        </section>
      )}
    </MemberPageFrame>
  );
}
