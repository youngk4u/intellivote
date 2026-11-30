import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import { BottomNav } from "@/components/BottomNav";
import { Icon } from "@/components/Icon";
import { getSessionUser } from "@/auth";

export const metadata: Metadata = {
  title: "Intellivote | U.S. Voter Guide",
  description:
    "A non-partisan tool to understand every candidate on your ballot and match them to your personal policy preferences.",
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#155346",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  const initial = user?.name?.charAt(0) ?? user?.email?.charAt(0) ?? "?";
  return (
    <html lang="en">
      <body className="min-h-screen">
        {/* Top bar — visible on mobile (compact) and desktop (full) */}
        <header className="sticky top-0 z-20 border-b border-border bg-surface/85 backdrop-blur">
          <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
            <Link href="/app" className="flex items-center gap-2 font-semibold">
              <span className="grid h-8 w-8 place-items-center rounded-2xl bg-accent text-white">
                <Icon name="vote" size={18} />
              </span>
              <span className="font-serif text-2xl tracking-tight">Intellivote</span>
            </Link>
            <nav className="hidden items-center gap-4 text-sm md:flex">
              <Link href="/directory" className="text-muted hover:text-ink">Directory</Link>
              <Link href="/quiz" className="text-muted hover:text-ink">Match</Link>
              <Link href="/ballot" className="text-muted hover:text-ink">Ballot</Link>
              <Link href="/transparency" className="text-muted hover:text-ink">Trust</Link>
              <Link href="/profile" className="text-muted hover:text-ink">You</Link>
            </nav>
            <div className="flex items-center gap-2">
              <Link href="/quiz" className="ivBtnPrimary py-2 px-3 text-xs sm:text-sm">
                <Icon name="sparkles" size={16} />
                <span>My priorities</span>
              </Link>
              {user ? (
                <Link
                  href="/profile"
                  className="grid h-9 w-9 place-items-center rounded-full border border-border bg-page text-sm font-semibold uppercase text-accent hover:shadow-pop transition"
                  title={`Signed in as ${user.email}`}
                  aria-label={`Signed in as ${user.email}. View profile.`}
                >
                  {user.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={user.image} alt="" className="h-full w-full rounded-full object-cover" />
                  ) : (
                    initial
                  )}
                </Link>
              ) : (
                <Link
                  href="/auth/signin"
                  className="hidden text-xs text-muted hover:text-ink sm:inline"
                >
                  Sign in
                </Link>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-5xl px-4 pb-28 pt-4 md:pb-12">{children}</main>

        <footer className="mx-auto max-w-5xl px-4 pb-24 pt-6 text-center text-[11px] text-muted md:pb-10">
          Non-partisan ballot tool. Stance data is sourced from primary materials with citations.
          Visit the <a className="underline" href="/">Intellivote homepage</a> or see <Link className="underline" href="/about">how it works</Link>.
        </footer>

        <BottomNav />
      </body>
    </html>
  );
}
