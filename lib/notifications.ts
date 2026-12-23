import { toast } from "sonner";
import {
  normalizeError,
  safeNotificationMessage,
} from "@/lib/api-errors";

const DEFAULT_NOTIFICATION_DURATION = 4500;

export type NotificationOptions = {
  id?: string;
  description?: string;
  duration?: number;
};

function notificationId(type: string, message: string, id?: string) {
  return `${type}:${id || message.trim().toLocaleLowerCase()}`;
}

export function notifySuccess(message: string, options: NotificationOptions = {}) {
  const safeMessage = safeNotificationMessage(
    message,
    "Action completed successfully.",
  );
  return toast.success(safeMessage, {
    id: notificationId("success", safeMessage, options.id),
    description: options.description,
    duration: options.duration ?? DEFAULT_NOTIFICATION_DURATION,
  });
}

export function notifyError(error: unknown, options: NotificationOptions = {}) {
  const normalized = normalizeError(error);
  if (normalized.silent) return undefined;
  const defaultId = normalized.message.startsWith("Your session has expired")
    ? "session-expired"
    : undefined;
  return toast.error(normalized.message, {
    id: notificationId("error", normalized.message, options.id || defaultId),
    description: options.description,
    duration: options.duration ?? DEFAULT_NOTIFICATION_DURATION,
  });
}

export function notifyWarning(message: string, options: NotificationOptions = {}) {
  return toast.warning(message, {
    id: notificationId("warning", message, options.id),
    description: options.description,
    duration: options.duration ?? DEFAULT_NOTIFICATION_DURATION,
  });
}

export function notifyInfo(message: string, options: NotificationOptions = {}) {
  return toast.info(message, {
    id: notificationId("info", message, options.id),
    description: options.description,
    duration: options.duration ?? DEFAULT_NOTIFICATION_DURATION,
  });
}
