import {
  CalendarDays,
  Lightbulb,
  Luggage,
  SlidersHorizontal,
  Ticket,
  Wallet,
  type LucideIcon,
} from "lucide-react";

import type { TripTab } from "@/lib/trip-header";

export const TRIP_SECTIONS: {
  tab: TripTab;
  name: string;
  path: string;
  icon: LucideIcon;
}[] = [
  { tab: "plan", name: "Plan", path: "", icon: CalendarDays },
  { tab: "bookings", name: "Bookings", path: "/bookings", icon: Ticket },
  { tab: "ideas", name: "Ideas", path: "/ideas", icon: Lightbulb },
  { tab: "expenses", name: "Expenses", path: "/expenses", icon: Wallet },
  { tab: "packing", name: "Packing", path: "/packing", icon: Luggage },
  { tab: "preferences", name: "Preferences", path: "/preferences", icon: SlidersHorizontal },
];
