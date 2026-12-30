import Link from "next/link";
import { List, Map } from "lucide-react";

/** Switches the plan between its day list and its map, which have a page each. */
export function PlanSwitch({ tripId, view }: { tripId: string; view: "list" | "map" }) {
  const views = [
    { key: "list", name: "List", path: "", icon: List },
    { key: "map", name: "Map", path: "/map", icon: Map },
  ];
  return (
    <nav
      aria-label="Plan view"
      className="flex flex-[1_1_10rem] gap-1 rounded-xl bg-stone-200/70 p-1 md:max-w-60"
    >
      {views.map(({ key, name, path, icon: Icon }) => (
        <Link
          key={key}
          href={`/trips/${tripId}${path}`}
          aria-current={key === view ? "page" : undefined}
          className="flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium text-stone-600 transition-colors hover:text-ink aria-[current=page]:bg-card aria-[current=page]:text-ink aria-[current=page]:shadow-sm dark:aria-[current=page]:bg-stone-300"
        >
          <Icon size={16} aria-hidden />
          {name}
        </Link>
      ))}
    </nav>
  );
}
