const configuredApiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL?.replace(/\/+$/, "");
const apiBaseUrlFromLegacyConfig = configuredApiBaseUrl
  ? /\/api$/i.test(configuredApiBaseUrl)
    ? configuredApiBaseUrl
    : `${configuredApiBaseUrl}/api`
  : null;
export const USER_API_BASE =
  process.env.NEXT_PUBLIC_API_URL ||
  apiBaseUrlFromLegacyConfig ||
  "https://medtalk-l8td.onrender.com/api";
const ACCESS_TOKEN_KEY = "medtalk-user-access-token";
let accessTokenRefresh: Promise<void> | null = null;

export type ApiUser = {
  _id: string;
  fullName: string;
  email: string;
  mobile: string;
  affiliation: string;
  specialityId: string | { _id?: string; id?: string; specialityName?: string };
  profileImage: string | null;
  role: "user" | "admin";
  status: "pending" | "active";
};

export type AuthResult = {
  success?: boolean;
  message?: string;
  data?: unknown;
};

export function getAccessToken() {
  return typeof window === "undefined"
    ? null
    : localStorage.getItem(ACCESS_TOKEN_KEY);
}

export function saveAccessToken(token: string | null) {
  if (typeof window === "undefined") return;
  if (token) localStorage.setItem(ACCESS_TOKEN_KEY, token);
  else localStorage.removeItem(ACCESS_TOKEN_KEY);
}

export async function userApi<T = AuthResult>(
  path: string,
  options: RequestInit = {},
  authenticated = false,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !(options.body instanceof FormData)) {
    headers.set("Content-Type", "application/json");
  }
  if (authenticated) {
    const token = getAccessToken();
    if (token) headers.set("Authorization", `Bearer ${token}`);
  }
  const response = await fetch(`${USER_API_BASE}${path}`, {
    ...options,
    headers,
    credentials: "include",
    cache: "no-store",
  });
  const payload = (await response.json().catch(() => null)) as
    | (T & { message?: string })
    | null;
  if (!response.ok) {
    throw new Error(payload?.message || `Request failed (${response.status}).`);
  }
  return payload as T;
}

export function tokenFrom(result: AuthResult): string | null {
  const data = result.data;
  if (!data || typeof data !== "object") return null;
  const token = (data as Record<string, unknown>).accessToken;
  return typeof token === "string" ? token : null;
}

function refreshAccessToken() {
  if (!accessTokenRefresh) {
    accessTokenRefresh = (async () => {
      const refreshed = await userApi<AuthResult>("/auth/refresh-token", {
        method: "POST",
      });
      if (refreshed.success === false) {
        throw new Error(refreshed.message || "Could not restore your session.");
      }
      const token = tokenFrom(refreshed);
      if (!token) {
        throw new Error(
          "Session refresh response did not include an access token.",
        );
      }
      saveAccessToken(token);
    })().finally(() => {
      accessTokenRefresh = null;
    });
  }
  return accessTokenRefresh;
}

export function userFrom(result: AuthResult): ApiUser | null {
  const data = result.data;
  if (!data || typeof data !== "object") return null;
  const record = data as Record<string, unknown>;
  const user = record.user && typeof record.user === "object"
    ? record.user as Record<string, unknown>
    : record;
  const id = typeof user._id === "string" ? user._id : user.id;
  if (typeof id !== "string" || typeof user.fullName !== "string") return null;
  return { ...user, _id: id } as unknown as ApiUser;
}

export function memberFromUser(user: ApiUser) {
  const specialityId = typeof user.specialityId === "string"
    ? user.specialityId
    : user.specialityId?._id || user.specialityId?.id || "";
  const specialityName = typeof user.specialityId === "object"
    ? user.specialityId.specialityName
    : undefined;
  return {
    id: user._id,
    name: user.fullName,
    email: user.email,
    phoneCode: "+91",
    mobile: user.mobile,
    institute: user.affiliation,
    speciality: specialityName || specialityId,
    specialityId,
    profileImage: typeof user.profileImage === "string" ? user.profileImage : null,
    role: user.role,
  };
}

export async function currentUser(): Promise<ApiUser> {
  let result: AuthResult;
  if (!getAccessToken()) {
    try {
      await refreshAccessToken();
    } catch (cause) {
      saveAccessToken(null);
      throw cause;
    }
    try {
      result = await userApi("/auth/me", {}, true);
    } catch (cause) {
      saveAccessToken(null);
      throw cause;
    }
  } else {
    try {
      result = await userApi("/auth/me", {}, true);
    } catch {
      try {
        await refreshAccessToken();
        result = await userApi("/auth/me", {}, true);
      } catch (cause) {
        saveAccessToken(null);
        throw cause;
      }
    }
  }
  const user = userFrom(result);
  if (!user) throw new Error("Current user response did not include a user profile.");
  if (user.role !== "user") throw new Error("This account cannot access the User Side.");
  return user;
}

export async function restoreCurrentUser(): Promise<ApiUser> {
  try {
    await refreshAccessToken();
  } catch (cause) {
    if (!getAccessToken()) throw cause;
  }
  return currentUser();
}
