import Link from "next/link";

import { HOME_TABS, TopNav, type HomeTab } from "@/components/HomeTabs";
import { BottomBar, bottomBarItemClass } from "@/components/ui/BottomBar";

/**
 * The frame around the pages outside a trip: tabs across the top, or in a bar
 * at the bottom of a phone, like the sections inside a trip (TripShell).
 */
export function HomeShell({
  activeTab,
  title,
  action,
  narrow = false,
  children,
}: {
  activeTab: HomeTab;
  title: string;
  /** The page's main button, beside its title. */
  action?: React.ReactNode;
  /** Centers a page of text, answers, and settings, which gets hard to read any wider. */
  narrow?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-5xl px-4 pb-28 pt-6 sm:px-6 md:pb-14 md:pt-4">
      <TopNav activeTab={activeTab} />

      <main className={`md:mt-8 ${narrow ? "mx-auto max-w-2xl" : ""}`}>
        <div className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 gap-y-3">
          <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
          {action}
        </div>
        {children}
      </main>

      <BottomBar label="Main">
        {HOME_TABS.map(({ tab, name, href, icon: Icon }) => (
          <li key={tab} className="min-w-0 flex-1">
            <Link
              href={href}
              aria-current={tab === activeTab ? "page" : undefined}
              className={bottomBarItemClass}
            >
              <Icon size={23} aria-hidden />
              {name}
            </Link>
          </li>
        ))}
      </BottomBar>
    </div>
  );
}
