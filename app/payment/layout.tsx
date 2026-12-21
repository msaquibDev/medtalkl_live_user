import type { ReactNode } from "react";
import { MemberSessionProvider } from "@/components/MemberSession";

export default function PaymentLayout({ children }: { children: ReactNode }) {
  return <MemberSessionProvider>{children}</MemberSessionProvider>;
}
