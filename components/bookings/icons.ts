import { BedDouble, Car, Plane, Ticket, TrainFront, Utensils } from "lucide-react";

import type { BookingType } from "@/types";

export const BOOKING_ICONS: Record<BookingType, typeof Plane> = {
  FLIGHT: Plane,
  TRAIN: TrainFront,
  STAY: BedDouble,
  CAR: Car,
  FOOD: Utensils,
  OTHER: Ticket,
};
