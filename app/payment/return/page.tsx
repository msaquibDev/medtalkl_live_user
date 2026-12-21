import { Suspense } from "react";
import { PaymentResultPage } from "@/components/PaymentResultPages";

export default function PaymentReturnPage() {
  return (
    <Suspense fallback={<div className="member-loading" />}>
      <PaymentResultPage page="return" />
    </Suspense>
  );
}
