import { Skeleton } from "@/components/ui/skeleton";

export function ConferenceCardSkeleton() {
  return (
    <article className="conference-card conference-card-skeleton" aria-hidden="true">
      <Skeleton className="conference-cover skeleton-cover" />
      <div className="conference-card-body">
        <Skeleton className="skeleton-line skeleton-title" />
        <Skeleton className="skeleton-line" />
        <Skeleton className="skeleton-line skeleton-line-short" />
        <Skeleton className="skeleton-line skeleton-tags" />
        <Skeleton className="skeleton-button" />
      </div>
    </article>
  );
}

export function ConferenceGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="conference-grid" role="status" aria-label="Loading conferences">
      {Array.from({ length: count }, (_, index) => (
        <ConferenceCardSkeleton key={index} />
      ))}
    </div>
  );
}

export function ConferenceDetailSkeleton() {
  return (
    <article className="conference-detail-card" role="status" aria-label="Loading conference details">
      <Skeleton className="conference-detail-cover" />
      <div className="conference-detail-copy">
        <Skeleton className="skeleton-line skeleton-line-short" />
        <Skeleton className="skeleton-line skeleton-detail-title" />
        <Skeleton className="skeleton-line" />
        <Skeleton className="skeleton-line skeleton-line-short" />
        <Skeleton className="skeleton-paragraph" />
        <Skeleton className="skeleton-button" />
      </div>
    </article>
  );
}

export function HallGridSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="learning-grid" role="status" aria-label="Loading conference halls">
      {Array.from({ length: count }, (_, index) => (
        <article className="hall-card hall-card-skeleton" key={index}>
          <Skeleton className="hall-card-thumbnail" />
          <div className="hall-card-copy">
            <Skeleton className="skeleton-line skeleton-title" />
            <Skeleton className="skeleton-line skeleton-line-short" />
          </div>
        </article>
      ))}
    </div>
  );
}

export function VideoPlayerSkeleton() {
  return (
    <div className="video-detail-card" role="status" aria-label="Loading conference video">
      <Skeleton className="video-player-skeleton" />
      <div className="video-detail-copy">
        <Skeleton className="skeleton-line skeleton-detail-title" />
        <Skeleton className="skeleton-line" />
      </div>
    </div>
  );
}

export function ProfileFormSkeleton() {
  return (
    <div className="profile-form profile-form-skeleton" role="status" aria-label="Loading profile">
      <div className="profile-image-editor">
        <Skeleton className="profile-avatar-skeleton" />
        <div className="profile-image-actions">
          <Skeleton className="skeleton-line skeleton-line-short" />
          <Skeleton className="skeleton-button" />
        </div>
      </div>
      {Array.from({ length: 4 }, (_, index) => (
        <div className="profile-field-skeleton" key={index}>
          <Skeleton className="skeleton-line skeleton-label" />
          <Skeleton className="profile-input-skeleton" />
        </div>
      ))}
      <Skeleton className="skeleton-button" />
    </div>
  );
}

export function MemberPageSkeleton({ cards = true }: { cards?: boolean }) {
  return (
    <main className="member-page" role="status" aria-label="Loading page">
      <div className="member-welcome member-welcome-skeleton">
        <div>
          <Skeleton className="skeleton-line skeleton-line-short" />
          <Skeleton className="skeleton-line skeleton-heading" />
          <Skeleton className="skeleton-line skeleton-line-long" />
        </div>
      </div>
      {cards ? <ConferenceGridSkeleton /> : <ProfileFormSkeleton />}
    </main>
  );
}

export function MemberFrameSkeleton({ cards = true }: { cards?: boolean }) {
  return (
    <main className="member-page member-frame-skeleton" role="status" aria-label="Loading page">
      <div className="member-welcome">
        <div>
          <Skeleton className="skeleton-line skeleton-line-short" />
          <Skeleton className="skeleton-line skeleton-heading" />
          <Skeleton className="skeleton-line skeleton-line-long" />
        </div>
      </div>
      {cards ? <ConferenceGridSkeleton /> : <ProfileFormSkeleton />}
    </main>
  );
}
