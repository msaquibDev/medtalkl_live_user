import { Suspense } from "react";
import { UserAuthPage } from "@/components/UserAuthPage";

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="member-loading" />}>
      <UserAuthPage mode="login" />
    </Suspense>
  );
}
