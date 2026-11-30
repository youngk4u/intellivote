"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "./Icon";

const TABS = [
  { href: "/app",        label: "Home",   icon: "home" as const },
  { href: "/directory", label: "Directory", icon: "search" as const },
  { href: "/quiz",    label: "Match",  icon: "sparkles" as const },
  { href: "/ballot",  label: "Ballot", icon: "checklist" as const },
  { href: "/profile", label: "You",    icon: "user" as const },
];

export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 backdrop-blur md:hidden"
      style={{ paddingBottom: "var(--safe-bottom)" }}
    >
      <ul className="mx-auto grid max-w-md grid-cols-5">
        {TABS.map((t) => {
          const active = t.href === "/app" ? pathname === "/app" : pathname?.startsWith(t.href);
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                className={
                  "flex flex-col items-center gap-1 py-2 text-[11px] " +
                  (active ? "text-accent" : "text-muted")
                }
              >
                <Icon name={t.icon} size={22} />
                <span className="font-medium">{t.label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
