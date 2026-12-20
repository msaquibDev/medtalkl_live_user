import { Suspense } from "react";
import { PaymentResultPage } from "@/components/PaymentResultPages";

export default function PaymentFailedPage() {
  return (
    <Suspense fallback={<div className="member-loading" />}>
      <PaymentResultPage page="failed" />
    </Suspense>
  );
}
