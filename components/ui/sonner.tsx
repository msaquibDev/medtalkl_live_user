"use client";

import { Toaster as SonnerToaster, type ToasterProps } from "sonner";

export function Toaster(props: ToasterProps) {
  return (
    <SonnerToaster
      position="bottom-right"
      theme="light"
      richColors
      closeButton
      duration={4500}
      toastOptions={{
        classNames: {
          toast: "medtalk-toast",
          title: "medtalk-toast-title",
          description: "medtalk-toast-description",
          actionButton: "medtalk-toast-action",
          cancelButton: "medtalk-toast-cancel",
        },
      }}
      {...props}
    />
  );
}
