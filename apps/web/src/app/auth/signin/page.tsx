import { redirect } from "next/navigation";
import { getSessionUser } from "@/auth";
import { privateBeta } from "@/lib/private-beta";
import { SignInForm } from "./sign-in-form";

export const dynamic = "force-dynamic";

export default async function SignInPage({ searchParams }: { searchParams: { error?: string } }) {
  if (await getSessionUser()) redirect("/onboard/age");
  return <main className="mx-auto max-w-md space-y-4 px-5 py-16">
    <a href="/" className="text-sm text-accent">← Intellivote home</a>
    {searchParams.error && <p role="alert" className="ivCard p-4">
      {searchParams.error === "AccessDenied" ? "This account doesn’t have a beta invitation. Try your invited Google account." : "Sign-in could not be completed. Please try again."}
    </p>}
    <SignInForm beta={privateBeta()} />
  </main>;
}
