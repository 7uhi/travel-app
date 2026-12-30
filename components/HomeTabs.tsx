import Link from "next/link";
import { CircleUserRound, Compass, Map, type LucideIcon } from "lucide-react";

export type HomeTab = "trips" | "profile" | "account";

export const HOME_TABS: { tab: HomeTab; name: string; href: string; icon: LucideIcon }[] = [
  { tab: "trips", name: "Trips", href: "/trips", icon: Map },
  { tab: "profile", name: "Travel profile", href: "/profile", icon: Compass },
  { tab: "account", name: "Account", href: "/account", icon: CircleUserRound },
];

/** Roam's logo and the main tabs, across the top of every signed-in page on wider screens. */
export function TopNav({
  activeTab,
  within = false,
}: {
  activeTab: HomeTab;
  /** On a page under the tab, such as one trip, rather than the tab's own page. */
  within?: boolean;
}) {
  return (
    <nav aria-label="Main" className="hidden items-center gap-1 md:flex">
      <Link
        href="/trips"
        className="mr-4 flex min-h-11 items-center gap-2.5 rounded-xl font-display text-2xl font-bold"
      >
        <span
          aria-hidden
          className="flex size-9 items-center justify-center rounded-[0.65rem] bg-brand text-xl text-page"
        >
          R
        </span>
        Roam
      </Link>
      <ul className="flex flex-1 gap-1">
        {HOME_TABS.map(({ tab, name, href, icon: Icon }) => (
          <li key={tab} className="last:ml-auto">
            <Link
              href={href}
              aria-current={tab === activeTab ? (within ? "true" : "page") : undefined}
              className="flex min-h-11 items-center gap-2 rounded-full px-4 font-medium text-stone-600 transition-colors hover:text-ink aria-[current]:bg-stone-100 aria-[current]:font-semibold aria-[current]:text-ink"
            >
              <Icon size={18} aria-hidden />
              {name}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
