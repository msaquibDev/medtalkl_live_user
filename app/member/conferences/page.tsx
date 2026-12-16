import { PublicConferenceListing } from "@/components/PublicConferencePages";
import { Suspense } from "react";

export default function ConferencesPage() {
  return (
    <Suspense fallback={<div className="member-loading" />}>
      <PublicConferenceListing />
    </Suspense>
  );
}
