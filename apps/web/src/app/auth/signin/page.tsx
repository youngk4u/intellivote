"use client";
import { signIn } from "next-auth/react";
import { useState } from "react";

export default function SignIn() {
  const [email, setEmail] = useState("");
  return (
    <div className="mx-auto max-w-sm space-y-4 rounded-lg bg-white p-6 shadow-sm">
      <h1 className="text-xl font-semibold">Sign in</h1>
      <p className="text-sm text-slate-600">
        We use sign-in only to save your preferences and prevent ballot-stuffing in pro/con votes.
        We never sell your data and never use it for political targeting.
      </p>
      <button
        onClick={() => signIn("google", { callbackUrl: "/onboard/age" })}
        className="w-full rounded-md border px-3 py-2 text-sm hover:bg-slate-50"
      >
        Continue with Google
      </button>
      <div className="text-center text-xs text-slate-500">— or —</div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          signIn("email", { email, callbackUrl: "/onboard/age" });
        }}
        className="space-y-2"
      >
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          className="w-full rounded-md border px-3 py-2 text-sm"
        />
        <button
          type="submit"
          className="w-full rounded-md bg-accent px-3 py-2 text-sm font-medium text-white"
        >
          Send magic link
        </button>
      </form>
    </div>
  );
}
