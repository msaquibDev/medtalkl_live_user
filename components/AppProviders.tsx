"use client";

import { useEffect } from "react";
import type { ReactNode } from "react";
import { CatalogProvider } from "@/components/CatalogProvider";
import { notifyError } from "@/lib/notifications";

export function AppProviders({ children }: { children: ReactNode }) {
  useEffect(() => {
    const handleError = (event: ErrorEvent) => {
      if (event.target !== window) return;
      notifyError(event.error || event.message);
    };
    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      notifyError(event.reason);
    };

    window.addEventListener("error", handleError);
    window.addEventListener("unhandledrejection", handleUnhandledRejection);
    return () => {
      window.removeEventListener("error", handleError);
      window.removeEventListener(
        "unhandledrejection",
        handleUnhandledRejection,
      );
    };
  }, []);

  return <CatalogProvider>{children}</CatalogProvider>;
}

