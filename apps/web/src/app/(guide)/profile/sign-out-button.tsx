"use client";
import { signOut } from "next-auth/react";

export function SignOutButton() {
  return <button className="ivBtnGhost text-xs" onClick={() => signOut({ callbackUrl: "/" })}>
    Sign out
  </button>;
}
