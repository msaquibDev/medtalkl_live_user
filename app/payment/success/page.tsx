import { Suspense } from "react";
import { PaymentResultPage } from "@/components/PaymentResultPages";

export default function PaymentSuccessPage() {
  return (
    <Suspense fallback={<div className="member-loading" />}>
      <PaymentResultPage page="success" />
    </Suspense>
  );
}
