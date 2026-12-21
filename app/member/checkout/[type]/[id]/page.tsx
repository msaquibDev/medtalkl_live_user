import { notFound, redirect } from "next/navigation";
import { DemoCheckoutPage } from "@/components/MemberPortal";

export default async function CheckoutRoute({
  params,
}: {
  params: Promise<{ type: string; id: string }>;
}) {
  const { type, id } = await params;
  if (type === "conference") {
    redirect(
      `/member/conferences/${encodeURIComponent(id)}?register=paid`,
    );
  }
  if (type === "video") return <DemoCheckoutPage />;
  notFound();
}
