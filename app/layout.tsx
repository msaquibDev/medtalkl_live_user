import type { Metadata } from "next";
import "./globals.css";
import { AppProviders } from "@/components/AppProviders";
import { Toaster } from "@/components/ui/sonner";

export const metadata: Metadata = {
  title: "Meditalk Live | Medical conferences and learning",
  description: "Discover medical conferences, faculty talks, and on demand learning.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <AppProviders>{children}</AppProviders>
        <Toaster />
      </body>
    </html>
  );
}
