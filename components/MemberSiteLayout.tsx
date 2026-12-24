"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Menu, X, ArrowRight } from "lucide-react";
import { BrandLogo } from "@/components/BrandLogo";
import type { Member } from "@/lib/catalog/model";
import {
  MemberSessionProvider,
  memberInitials,
  useMemberSessionState,
  useOptionalMemberSessionState,
} from "@/components/MemberSession";
import { saveAccessToken, userApi, type AuthResult } from "@/lib/user-auth";
import { notifyError, notifySuccess } from "@/lib/notifications";

export function MemberHeader({
  signedIn = false,
  authLoading = false,
  member,
  onLogout,
}: {
  signedIn?: boolean;
  authLoading?: boolean;
  member?: Member | null;
  onLogout?: () => void;
}) {
  const [openPathname, setOpenPathname] = useState<string | null>(null);
  const pathname = usePathname();
  const open = openPathname === pathname;
  const isActive = (section: string) => {
    if (section === "dashboard") return pathname === "/member/dashboard";
    if (section === "conferences") {
      return (
        pathname === "/member/conferences" ||
        pathname.startsWith("/member/conferences/")
      );
    }
    return (
      pathname === `/member/${section}` ||
      pathname.startsWith(`/member/${section}/`)
    );
  };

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
        {authLoading ? (
          <div className="header-actions">
            <span
              className="member-auth-loading"
              role="status"
              aria-label="Checking your session"
            />
          </div>
        ) : signedIn ? (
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
              <Link
                href="/member/dashboard"
                onClick={closeMenu}
                className={isActive("dashboard") ? "is-active" : undefined}
                aria-current={isActive("dashboard") ? "page" : undefined}
              >
                Home
              </Link>
              <Link
                href="/member/conferences?status=All"
                onClick={closeMenu}
                className={isActive("conferences") ? "is-active" : undefined}
                aria-current={isActive("conferences") ? "page" : undefined}
              >
                Conferences
              </Link>
              <Link
                href="/member/faculty"
                onClick={closeMenu}
                className={isActive("faculty") ? "is-active" : undefined}
                aria-current={isActive("faculty") ? "page" : undefined}
              >
                Faculty
              </Link>
              <Link
                href="/member/learning"
                onClick={closeMenu}
                className={isActive("learning") ? "is-active" : undefined}
                aria-current={isActive("learning") ? "page" : undefined}
              >
                My Learning
              </Link>
              <Link
                href="/member/profile"
                className={`member-chip${isActive("profile") ? " is-active" : ""}`}
                onClick={closeMenu}
                aria-current={isActive("profile") ? "page" : undefined}
                aria-label="My profile"
                title="My profile"
              >
                <MemberAvatar
                  name={member?.name}
                  src={member?.profileImage}
                  size={31}
                  className="member-chip-avatar"
                />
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

export function MemberAvatar({
  name,
  src,
  size,
  className = "",
  alt = "",
}: {
  name?: string | null;
  src?: string | null;
  size: number;
  className?: string;
  alt?: string;
}) {
  const [failedSource, setFailedSource] = useState<string | null>(null);
  return (
    <span
      className={`member-avatar ${className}`}
      style={{ width: size, height: size, fontSize: size <= 40 ? 10 : 24 }}
    >
      {src && failedSource !== src ? (
        <Image
          src={src}
          alt={alt}
          width={size}
          height={size}
          unoptimized
          onError={() => setFailedSource(src)}
        />
      ) : (
        memberInitials(name)
      )}
    </span>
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

function SiteLayoutContent({ children }: { children: ReactNode }) {
  const { member, ready: authReady, setMember } = useMemberSessionState();
  const router = useRouter();

  async function logout() {
    try {
      const result = await userApi<AuthResult>(
        "/auth/logout",
        { method: "POST" },
        true,
        {
          refreshOnUnauthorized: false,
          unauthorizedFallback:
            "The server could not confirm sign out. You have been signed out on this device.",
        },
      );
      if (result?.success === false) {
        throw new Error(
          result.message || "The server could not confirm sign out.",
        );
      }
      notifySuccess(result?.message || "You are signed out.");
    } catch (cause) {
      notifyError(cause);
    } finally {
      saveAccessToken(null);
      setMember(null);
      router.push("/");
    }
  }

  const headerSignedIn = authReady && Boolean(member);
  return (
    <div className="member-site">
      <MemberHeader
        signedIn={headerSignedIn}
        authLoading={!authReady}
        member={member}
        onLogout={() => void logout()}
      />
      {children}
      <MemberFooter signedIn={headerSignedIn} />
    </div>
  );
}

export function SiteLayout({ children }: { children: ReactNode }) {
  const session = useOptionalMemberSessionState();
  return session ? (
    <SiteLayoutContent>{children}</SiteLayoutContent>
  ) : (
    <MemberSessionProvider>
      <SiteLayoutContent>{children}</SiteLayoutContent>
    </MemberSessionProvider>
  );
}

export function MemberAppLayout({ children }: { children: ReactNode }) {
  return <SiteLayout>{children}</SiteLayout>;
}
