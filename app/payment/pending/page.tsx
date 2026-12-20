import { Suspense } from "react";
import { PaymentResultPage } from "@/components/PaymentResultPages";

export default function PaymentPendingPage() {
  return (
    <Suspense fallback={<div className="member-loading" />}>
      <PaymentResultPage page="pending" />
    </Suspense>
  );
}
