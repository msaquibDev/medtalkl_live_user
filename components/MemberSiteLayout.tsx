"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Menu, X, ArrowRight } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import type { Member } from "@/lib/catalog/model";
import {
  currentUser,
  getAccessToken,
  memberFromUser,
  saveAccessToken,
  userApi,
} from "@/lib/user-auth";

const MEMBER_SESSION_KEY = "meditalk-member";

function readMember(): Member | null {
  try {
    return JSON.parse(
      sessionStorage.getItem(MEMBER_SESSION_KEY) || "null",
    ) as Member | null;
  } catch {
    return null;
  }
}

export function MemberHeader({
  signedIn = false,
  member,
  onLogout,
}: {
  signedIn?: boolean;
  member?: Member | null;
  onLogout?: () => void;
}) {
  const [openPathname, setOpenPathname] = useState<string | null>(null);
  const pathname = usePathname();
  const open = openPathname === pathname;

  function closeMenu() {
    setOpenPathname(null);
  }

  return (
    <header className="site-header">
      <div className="site-header-inner">
        <BrandLogo
          href={signedIn ? "/member/dashboard" : "/"}
          className="site-brand"
          label="Medtalk.live home"
        />
        {signedIn ? (
          <>
            <button
              className="mobile-menu"
              onClick={() =>
                setOpenPathname((current) =>
                  current === pathname ? null : pathname,
                )
              }
              aria-label={open ? "Close menu" : "Open menu"}
              aria-expanded={open}
              aria-controls="member-navigation"
            >
              {open ? <X /> : <Menu />}
            </button>
            <nav
              id="member-navigation"
              aria-label="Member navigation"
              className={`member-nav ${open ? "is-open" : ""}`}
            >
              <Link href="/member/dashboard" onClick={closeMenu}>
                Home
              </Link>
              <Link href="/member/conferences?status=Live" onClick={closeMenu}>
                Conferences
              </Link>
              <Link href="/member/faculty" onClick={closeMenu}>
                Faculty
              </Link>
              <Link href="/member/learning" onClick={closeMenu}>
                My Learning
              </Link>
              <Link
                href="/member/profile"
                className="member-chip"
                onClick={closeMenu}
              >
                <span className="member-chip-avatar">
                  {member?.profileImage ? (
                    <Image
                      src={member.profileImage}
                      alt=""
                      width={31}
                      height={31}
                      unoptimized
                    />
                  ) : (
                    (member?.name || "Doctor")
                      .split(" ")
                      .map((part) => part[0])
                      .slice(0, 2)
                      .join("")
                      .toUpperCase()
                  )}
                </span>
                {member?.name || "My Profile"}
              </Link>
              {/* <button
                className="member-logout"
                onClick={onLogout}
                type="button"
              >
                Log Out
              </button> */}
            </nav>
          </>
        ) : (
          <div className="header-actions">
            <Link className="login-link" href="/login">
              Login
            </Link>
            <Link className="button button-primary" href="/register">
              Register <ArrowRight size={15} />
            </Link>
          </div>
        )}
      </div>
    </header>
  );
}

export function MemberFooter({ signedIn = false }: { signedIn?: boolean }) {
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <Link href="/" className="footer-logo">
          Medtalk<span>.Live</span>
        </Link>
        <nav>
          <Link href="/#about">About Us</Link>
          <Link href="/#contact">Contact Us</Link>
          {signedIn ? (
            <>
              <Link href="/member/dashboard">My Dashboard</Link>
              <Link href="/member/profile">My Profile</Link>
            </>
          ) : (
            <Link href="/login">Login</Link>
          )}
        </nav>
        <p>
          © 2026 HealthcareTalk.Live by SaaScraft Studio (India) Pvt. Ltd. All
          rights reserved.
        </p>
      </div>
    </footer>
  );
}

export function SiteLayout({
  children,
  signedIn = false,
  member,
}: {
  children: ReactNode;
  signedIn?: boolean;
  member?: Member | null;
}) {
  const [activeMember, setActiveMember] = useState<Member | null>(
    member ?? null,
  );
  const [authReady, setAuthReady] = useState(false);
  const router = useRouter();

  useEffect(() => {
    let active = true;
    const sync = () => {
      const saved = readMember();
      if (saved && active) setActiveMember(saved);
      if (!getAccessToken()) {
        if (active) {
          setActiveMember(null);
          setAuthReady(true);
        }
        return;
      }
      currentUser()
        .then((user) => {
          if (!active) return;
          const next = memberFromUser(user);
          sessionStorage.setItem(MEMBER_SESSION_KEY, JSON.stringify(next));
          setActiveMember(next);
          setAuthReady(true);
        })
        .catch(() => {
          if (!active) return;
          saveAccessToken(null);
          sessionStorage.removeItem(MEMBER_SESSION_KEY);
          setActiveMember(null);
          setAuthReady(true);
        });
    };
    sync();
    window.addEventListener("medtalk:member-updated", sync);
    return () => {
      active = false;
      window.removeEventListener("medtalk:member-updated", sync);
    };
  }, []);

  async function logout() {
    await userApi("/auth/logout", { method: "POST" }, true).catch(
      () => undefined,
    );
    saveAccessToken(null);
    sessionStorage.removeItem(MEMBER_SESSION_KEY);
    setActiveMember(null);
    setAuthReady(true);
    router.push("/");
  }

  const headerMember = activeMember;
  const headerSignedIn = authReady ? Boolean(headerMember) : signedIn;
  return (
    <div className="member-site">
      <MemberHeader
        signedIn={headerSignedIn}
        member={headerMember}
        onLogout={() => void logout()}
      />
      {children}
      <MemberFooter signedIn={headerSignedIn} />
    </div>
  );
}

export function MemberAppLayout({ children }: { children: ReactNode }) {
  return <SiteLayout>{children}</SiteLayout>;
}
