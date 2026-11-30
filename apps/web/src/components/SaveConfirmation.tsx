"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "./Icon";

/**
 * Post-save confirmation card. Two modes:
 *  - signed-out: confirms cached locally + nudges sign-in
 *  - signed-in:  confirms saved to account, no nudge
 * Session state is pulled from NextAuth's /api/auth/session endpoint
 * on mount — avoids forcing SessionProvider into the layout for one card.
 */
export function SaveConfirmation({ message }: { message?: string }) {
  const [status, setStatus] = useState<"loading" | "signed-in" | "signed-out">("loading");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/session", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled) return;
        setStatus(data?.user ? "signed-in" : "signed-out");
      })
      .catch(() => !cancelled && setStatus("signed-out"));
    return () => {
      cancelled = true;
    };
  }, []);

  const signedIn = status === "signed-in";

  return (
    <div className="ivCard border-l-4 border-good bg-emerald-50 p-4 text-sm">
      <div className="flex items-start gap-2">
        <Icon name="checklist" size={18} className="mt-0.5 text-good" />
        <div className="flex-1">
          <div className="font-semibold text-good">
            {message ?? (signedIn ? "Saved to your account." : "Saved to this browser.")}
          </div>
          {status === "loading" ? null : signedIn ? (
            <>
              <p className="mt-1 text-xs text-emerald-900/80">
                These preferences are now synced to your account — they&apos;ll follow you across
                devices.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link href="/app" className="ivBtnPrimary text-xs px-3 py-1.5">
                  <Icon name="home" size={14} /> See my matches
                </Link>
                <Link href="/profile" className="ivBtnGhost text-xs px-3 py-1.5">
                  <Icon name="user" size={14} /> Profile
                </Link>
              </div>
            </>
          ) : (
            <>
              <p className="mt-1 text-xs text-emerald-900/80">
                Your preferences are stored against this browser and will match candidates on this
                device.
                <strong className="ml-1">
                  Sign in and we&apos;ll move them onto your account automatically,
                </strong>{" "}
                so they follow you across devices and you can post pro/con arguments.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link href="/auth/signin" className="ivBtnPrimary text-xs px-3 py-1.5">
                  <Icon name="user" size={14} /> Sign in to keep these
                </Link>
                <Link href="/app" className="ivBtnGhost text-xs px-3 py-1.5">
                  <Icon name="home" size={14} /> See my matches
                </Link>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
