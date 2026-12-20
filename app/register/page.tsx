import { Suspense } from "react";
import { UserAuthPage } from "@/components/UserAuthPage";

export default function RegisterPage() {
  return (
    <Suspense fallback={<div className="member-loading" />}>
      <UserAuthPage mode="register" />
    </Suspense>
  );
}
