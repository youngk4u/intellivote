import Link from "next/link";
import { SignOutButton } from "./sign-out-button";
import { Icon } from "@/components/Icon";
import { getSessionUser } from "@/auth";
import { prisma } from "@iv/db";

export const dynamic = "force-dynamic";

export default async function ProfilePage() {
  const user = await getSessionUser();
  const prefCount = user
    ? await prisma.userPreference.count({ where: { userId: user.id } })
    : 0;
  const ballotCount = user
    ? await prisma.ballotPick.count({ where: { userId: user.id } })
    : 0;

  const initial = user?.name?.charAt(0) ?? user?.email?.charAt(0) ?? "?";

  return (
    <div className="space-y-4">
      <header className="ivCard overflow-hidden">
        <div className="h-16 bg-gradient-to-br from-accent/15 to-accentSoft" />
        <div className="-mt-10 px-5 pb-5">
          {user?.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={user.image}
              alt=""
              className="h-20 w-20 rounded-3xl border-4 border-white object-cover shadow-card"
            />
          ) : (
            <div className="grid h-20 w-20 place-items-center rounded-3xl border-4 border-white bg-page text-2xl font-semibold uppercase text-accent shadow-card">
              {initial}
            </div>
          )}

          {user ? (
            <>
              <h1 className="mt-3 text-xl font-semibold">
                {user.name ?? user.email.split("@")[0]}
              </h1>
              <p className="text-xs text-muted">{user.email}</p>
              <p className="mt-2 text-xs text-good">
                <Icon name="checklist" size={12} className="-mt-0.5 inline" /> Signed in — your
                preferences sync across devices.
              </p>
              <p className="mt-1 text-xs text-muted">
                {prefCount} stance{prefCount === 1 ? "" : "s"} saved · {ballotCount} ballot pick
                {ballotCount === 1 ? "" : "s"}
              </p>
              <div className="mt-3 flex gap-2">
                <SignOutButton />
              </div>
            </>
          ) : (
            <>
              <h1 className="mt-3 text-xl font-semibold">You</h1>
              <p className="text-xs text-muted">
                Sign in to save your preferences across devices and post pro/con arguments.
              </p>
              <div className="mt-3 flex gap-2">
                <Link href="/auth/signin" className="ivBtnPrimary">
                  <Icon name="user" size={16} /> Sign in
                </Link>
              </div>
            </>
          )}
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-2">
        <Link href="/quiz" className="ivCard flex items-center gap-3 p-4 hover:shadow-pop transition">
          <span className="grid h-10 w-10 place-items-center rounded-2xl bg-accentSoft text-accent">
            <Icon name="sparkles" size={18} />
          </span>
          <div>
            <div className="font-semibold">Update preferences</div>
            <div className="text-xs text-muted">Sliders or describe yourself</div>
          </div>
        </Link>

        <Link href="/app" className="ivCard flex items-center gap-3 p-4 hover:shadow-pop transition">
          <span className="grid h-10 w-10 place-items-center rounded-2xl bg-accentSoft text-accent">
            <Icon name="home" size={18} />
          </span>
          <div>
            <div className="font-semibold">Your ballot</div>
            <div className="text-xs text-muted">Race feed for your jurisdiction</div>
          </div>
        </Link>

        <Link href="/transparency" className="ivCard flex items-center gap-3 p-4 hover:shadow-pop transition">
          <span className="grid h-10 w-10 place-items-center rounded-2xl bg-accentSoft text-accent">
            <Icon name="shield" size={18} />
          </span>
          <div>
            <div className="font-semibold">Trust dashboard</div>
            <div className="text-xs text-muted">Live ad-fairness audit</div>
          </div>
        </Link>

        <Link href="/about" className="ivCard flex items-center gap-3 p-4 hover:shadow-pop transition">
          <span className="grid h-10 w-10 place-items-center rounded-2xl bg-accentSoft text-accent">
            <Icon name="info" size={18} />
          </span>
          <div>
            <div className="font-semibold">How it works</div>
            <div className="text-xs text-muted">Algorithm &amp; bias guards</div>
          </div>
        </Link>
      </div>
    </div>
  );
}
