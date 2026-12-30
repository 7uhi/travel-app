import Link from "next/link";
import { CircleUserRound, Compass, Map, type LucideIcon } from "lucide-react";

import { BottomBar, bottomBarItemClass } from "@/components/ui/BottomBar";

type HomeTab = "trips" | "profile" | "account";

const HOME_TABS: { tab: HomeTab; name: string; href: string; icon: LucideIcon }[] = [
  { tab: "trips", name: "Trips", href: "/trips", icon: Map },
  { tab: "profile", name: "Travel profile", href: "/profile", icon: Compass },
  { tab: "account", name: "Account", href: "/account", icon: CircleUserRound },
];

/**
 * The frame around the pages outside a trip: tabs across the top, or in a bar
 * at the bottom of a phone, like the sections inside a trip (TripShell).
 */
export function HomeShell({
  activeTab,
  title,
  action,
  children,
}: {
  activeTab: HomeTab;
  title: string;
  /** The page's main button, beside its title. */
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  const current = (tab: HomeTab) => (tab === activeTab ? "page" : undefined);

  return (
    <div className="mx-auto max-w-6xl px-4 pb-28 pt-6 sm:px-6 md:pb-14">
      <nav aria-label="Main" className="mb-8 hidden md:block">
        <ul className="-ml-4 flex gap-1">
          {HOME_TABS.map(({ tab, name, href, icon: Icon }) => (
            <li key={tab} className="last:ml-auto">
              <Link
                href={href}
                aria-current={current(tab)}
                className="flex min-h-11 items-center gap-2 rounded-full px-4 font-medium text-stone-600 transition-colors hover:text-ink aria-[current=page]:bg-stone-100 aria-[current=page]:font-semibold aria-[current=page]:text-ink"
              >
                <Icon size={18} aria-hidden />
                {name}
              </Link>
            </li>
          ))}
        </ul>
      </nav>

      <main>
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
          {action}
        </div>
        {children}
      </main>

      <BottomBar label="Main">
        {HOME_TABS.map(({ tab, name, href, icon: Icon }) => (
          <li key={tab} className="min-w-0 flex-1">
            <Link href={href} aria-current={current(tab)} className={bottomBarItemClass}>
              <Icon size={23} aria-hidden />
              {name}
            </Link>
          </li>
        ))}
      </BottomBar>
    </div>
  );
}
