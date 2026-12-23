export type ApiErrorKind = "http" | "network" | "aborted";

export class ApiError extends Error {
  readonly status: number;
  readonly kind: ApiErrorKind;

  constructor(message: string, status: number, kind: ApiErrorKind = "http") {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.kind = kind;
  }
}

function safeBackendMessage(value: unknown) {
  if (typeof value !== "string") return "";
  const message = value.trim();
  if (
    !message ||
    message.length > 240 ||
    /[\r\n]/.test(message) ||
    /stack trace|\bat\s+\w+\s*\(|mongodb|mongoose|sql state|syntaxerror|referenceerror|internal server error|exception:|bearer\s+\S+|[\w.+-]+@[\w.-]+\.[a-z]{2,}|(?:access[_ -]?token|refresh[_ -]?token|api[_ -]?key|private key|secret|password)\s*[:=]\s*\S+/i.test(
      message,
    )
  ) {
    return "";
  }
  return message;
}

export function safeNotificationMessage(value: string, fallback: string) {
  return safeBackendMessage(value) || fallback;
}

export function createApiError(
  status: number,
  backendMessage?: unknown,
  authenticated = false,
  unauthorizedFallback?: string,
) {
  const message = safeBackendMessage(backendMessage);
  let userMessage: string;

  if (status === 400) {
    userMessage = message || "We could not process that request. Check your details and try again.";
  } else if (status === 401) {
    userMessage = authenticated
      ? "Your session has expired. Sign in again to continue."
      : message ||
        unauthorizedFallback ||
        "We could not verify your sign-in details.";
  } else if (status === 403) {
    userMessage = message || "You do not have permission to complete this action.";
  } else if (status === 404) {
    userMessage = message || "The requested item could not be found.";
  } else if (status === 422) {
    userMessage = message || "Please correct the submitted information and try again.";
  } else if (status >= 500) {
    userMessage = "The service could not complete that request. Please try again later.";
  } else {
    userMessage = message || "The request could not be completed. Please try again.";
  }

  return new ApiError(userMessage, status);
}

export function normalizeError(error: unknown) {
  if (error instanceof ApiError) {
    return {
      message: error.message,
      silent: error.kind === "aborted",
    };
  }

  if (
    error instanceof DOMException &&
    error.name === "AbortError"
  ) {
    return { message: "", silent: true };
  }

  const candidate =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "";

  if (/failed to fetch|networkerror|network request failed|load failed/i.test(candidate)) {
    return {
      message: "Could not connect to the service. Check your connection and try again.",
      silent: false,
    };
  }

  if (
    /cannot read properties|is not defined|undefined|null|typeerror|referenceerror/i.test(
      candidate,
    )
  ) {
    return {
      message: "Something unexpected happened. Please try again.",
      silent: false,
    };
  }

  return {
    message:
      safeBackendMessage(candidate) ||
      "Something went wrong. Please try again.",
    silent: false,
  };
}
