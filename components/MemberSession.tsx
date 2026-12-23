"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";
import type { Member } from "@/lib/catalog/model";
import {
  currentUser,
  memberFromUser,
  restoreCurrentUser,
  saveAccessToken,
} from "@/lib/user-auth";
import { ApiError } from "@/lib/api-errors";
import { notifyError } from "@/lib/notifications";

export const MEMBER_SESSION_KEY = "meditalk-member";

export function memberInitials(name?: string | null) {
  const initials = name
    ?.trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  return initials || "U";
}

type MemberSession = {
  member: Member | null;
  ready: boolean;
  setMember: (member: Member | null) => void;
};

const MemberSessionContext = createContext<MemberSession | null>(null);

function readMember(): Member | null {
  try {
    return JSON.parse(
      sessionStorage.getItem(MEMBER_SESSION_KEY) || "null",
    ) as Member | null;
  } catch {
    return null;
  }
}

export function MemberSessionProvider({ children }: { children: ReactNode }) {
  const [member, setMemberState] = useState<Member | null>(null);
  const [ready, setReady] = useState(false);
  const pathname = usePathname();
  const initialRestore = useRef<ReturnType<typeof restoreCurrentUser> | null>(
    null,
  );
  const initialRestoreComplete = useRef(false);
  const syncVersion = useRef(0);

  const commitMember = useCallback((nextMember: Member | null) => {
    setMemberState(nextMember);
    if (nextMember) {
      sessionStorage.setItem(MEMBER_SESSION_KEY, JSON.stringify(nextMember));
    } else {
      sessionStorage.removeItem(MEMBER_SESSION_KEY);
    }
  }, []);
  const setMember = useCallback((nextMember: Member | null) => {
    syncVersion.current += 1;
    commitMember(nextMember);
  }, [commitMember]);

  useEffect(() => {
    let active = true;

    const sync = async (afterAuthChange = false) => {
      const requestVersion = ++syncVersion.current;
      const saved = readMember();
      if (saved && active && requestVersion === syncVersion.current) {
        setMemberState(saved);
      }

      try {
        const user = afterAuthChange || initialRestoreComplete.current
          ? await currentUser()
          : await (initialRestore.current ??= restoreCurrentUser());
        initialRestoreComplete.current = true;
        if (active && requestVersion === syncVersion.current) {
          commitMember(memberFromUser(user));
        }
      } catch (cause) {
        initialRestoreComplete.current = true;
        if (active && requestVersion === syncVersion.current) {
          saveAccessToken(null);
          commitMember(null);
          if (cause instanceof ApiError) notifyError(cause);
        }
      } finally {
        if (active && requestVersion === syncVersion.current) {
          setReady(true);
        }
      }
    };

    void sync();
    const handleMemberUpdated = () => void sync(true);
    const handleSessionExpired = () => {
      setMember(null);
      notifyError("Your session has expired. Sign in again to continue.", {
        id: "session-expired",
      });
    };
    window.addEventListener("medtalk:member-updated", handleMemberUpdated);
    window.addEventListener("medtalk:session-expired", handleSessionExpired);
    return () => {
      active = false;
      window.removeEventListener(
        "medtalk:member-updated",
        handleMemberUpdated,
      );
      window.removeEventListener(
        "medtalk:session-expired",
        handleSessionExpired,
      );
    };
  }, [pathname, commitMember, setMember]);

  return (
    <MemberSessionContext.Provider value={{ member, ready, setMember }}>
      {children}
    </MemberSessionContext.Provider>
  );
}

export function useMemberSessionState() {
  const session = useContext(MemberSessionContext);
  if (!session) {
    throw new Error(
      "useMemberSessionState must be used within MemberSessionProvider.",
    );
  }
  return session;
}

export function useOptionalMemberSessionState() {
  return useContext(MemberSessionContext);
}
