"use client";

import "maplibre-gl/dist/maplibre-gl.css";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Map as MapLibre, Marker } from "maplibre-gl";

import { BOOKING_ICONS } from "@/components/bookings/icons";
import { dayColor } from "@/lib/day-plan";
import { MAP_TILES_ORIGIN } from "@/lib/maps";
import { isDark } from "@/lib/theme";
import { groupPins, isOneSpot, type FoundPlace } from "@/lib/trip-map";

type Library = typeof import("maplibre-gl");

const styleUrl = (dark: boolean) => `${MAP_TILES_ORIGIN}/styles/${dark ? "fiord" : "positron"}`;

/** Close enough to see streets, without zooming all the way in on one pin. */
const MAX_ZOOM = 14;
/**
 * The room a pin needs, in pixels. A little less than its size below: edges may
 * overlap, but not enough to cover a number or a day's name.
 */
const PIN = { width: 27, height: 27 };
const DAY_PIN = { width: 60, height: 28 };

/**
 * The map and its pins. The pins are buttons in the page rather than drawn on
 * the map, so they work with a keyboard and a screen reader. They stay in the
 * plan's order whatever the map shows.
 */
export function MapCanvas({
  places,
  day,
  dayNames,
  selected,
  onSelect,
  onBroken,
}: {
  /** In the plan's order. */
  places: FoundPlace[];
  /** The day shown, or null for all of them, when the pins say which day they're on. */
  day: number | null;
  /** "Sun 1", for each of the trip's days. */
  dayNames: string[];
  /** The places in the card; their pin stands out. */
  selected: FoundPlace[];
  onSelect: (ids: string[]) => void;
  /** Called when there's no map to show, such as without WebGL. */
  onBroken: () => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState<{ map: MapLibre; library: Library } | null>(null);
  const map = loaded?.map;
  const [pins, setPins] = useState<{ group: FoundPlace[]; element: HTMLElement }[]>([]);
  const reportBroken = useEffectEvent(onBroken);

  useEffect(() => {
    let created: MapLibre | undefined;
    let removed = false;
    const themeChange = new MutationObserver(() => created?.setStyle(styleUrl(isDark())));

    // Loaded here because the library is large and only works in a browser.
    import("maplibre-gl")
      .then((maplibre) => {
        if (removed || !container.current) return;
        // Served by us, as the security policy only runs our own scripts.
        maplibre.setWorkerUrl(
          new URL("maplibre-gl/dist/maplibre-gl-worker.mjs", import.meta.url).href,
        );
        created = new maplibre.Map({
          container: container.current,
          style: styleUrl(isDark()),
          center: [0, 25],
          zoom: 1,
          dragRotate: false,
          pitchWithRotate: false,
          // The credits are below the map (TripMapView).
          attributionControl: false,
        });
        created.touchZoomRotate.disableRotation();
        created.addControl(new maplibre.NavigationControl({ showCompass: false }), "top-right");
        let styled = false;
        created.once("style.load", () => (styled = true));
        // Without the style there's no map. A missing tile or icon only leaves a gap.
        created.on("error", () => {
          if (!styled) reportBroken();
        });
        themeChange.observe(document.documentElement, { attributeFilter: ["data-theme"] });
        setLoaded({ map: created, library: maplibre });
      })
      .catch(() => {
        if (!removed) reportBroken();
      });

    return () => {
      removed = true;
      themeChange.disconnect();
      created?.remove();
      setLoaded(null);
    };
  }, []);

  // Shows all the places when they change: more were found, or another day.
  const key = JSON.stringify(places);
  useEffect(() => {
    if (!map) return;
    const shown: FoundPlace[] = JSON.parse(key);
    if (shown.length > 0) {
      map.fitBounds(boundsOf(shown), { padding: 56, maxZoom: MAX_ZOOM, duration: 500 });
    }
  }, [map, key]);

  // Pins that overlap share one until the map is zoomed in further.
  const allDays = day === null;
  useEffect(() => {
    if (!loaded) return;
    const { map, library } = loaded;
    const shown: FoundPlace[] = JSON.parse(key);
    let markers: Marker[] = [];
    let current = "";
    const size = allDays ? DAY_PIN : PIN;
    const clear = () => {
      for (const marker of markers) marker.remove();
      markers = [];
    };
    const draw = () => {
      const groups = groupPins(shown, (position) => map.project(position), size);
      const next = JSON.stringify(groups.map((group) => group.map(({ id }) => id)));
      if (next === current) return;
      current = next;
      clear();
      setPins(
        groups.map((group) => {
          const element = document.createElement("div");
          markers.push(new library.Marker({ element }).setLngLat(group[0].position).addTo(map));
          return { group, element };
        }),
      );
    };
    draw();
    map.on("zoomend", draw);
    return () => {
      map.off("zoomend", draw);
      clear();
      setPins([]);
    };
  }, [loaded, key, allDays]);

  // High enough to clear the card about the place at the bottom of the map.
  const center = selected.length > 0 ? JSON.stringify(selected[0].position) : null;
  useEffect(() => {
    if (!map || !center) return;
    const offset: [number, number] = [0, -map.getContainer().clientHeight / 4];
    map.easeTo({ center: JSON.parse(center), offset, duration: 400 });
  }, [map, center]);

  function press(group: FoundPlace[]) {
    if (!map) return;
    if (isOneSpot(group) || map.getZoom() >= map.getMaxZoom()) {
      onSelect(group.map(({ id }) => id));
    } else {
      onSelect([]);
      map.fitBounds(boundsOf(group), { padding: 72, duration: 500 });
    }
  }

  return (
    <>
      <div ref={container} className="size-full" />
      {pins.map(({ group, element }) =>
        createPortal(
          <Pin
            group={group}
            day={day}
            dayNames={dayNames}
            selected={group.some((place) => selected.some(({ id }) => id === place.id))}
            onClick={() => press(group)}
          />,
          element,
          group[0].id,
        ),
      )}
    </>
  );
}

/** The corners of the smallest box around the places: southwest, then northeast. */
function boundsOf(places: FoundPlace[]): [[number, number], [number, number]] {
  const lngs = places.map(({ position }) => position[0]);
  const lats = places.map(({ position }) => position[1]);
  return [
    [Math.min(...lngs), Math.min(...lats)],
    [Math.max(...lngs), Math.max(...lats)],
  ];
}

function Pin({
  group,
  day,
  dayNames,
  selected,
  onClick,
}: {
  group: FoundPlace[];
  day: number | null;
  dayNames: string[];
  selected: boolean;
  onClick: () => void;
}) {
  const [first] = group;
  const Icon = first.kind === "ACTIVITY" ? null : BOOKING_ICONS[first.kind];
  /** The day it's on, when that isn't clear from the day picked above the map. */
  const dayName = (place: FoundPlace) =>
    day === null && place.kind === "ACTIVITY" ? dayNames[place.days[0]] : null;
  const label = dayName(first);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      aria-label={group
        .map((place) => [dayName(place), place.title].filter(Boolean).join(": "))
        .join(", ")}
      className={`relative flex items-center justify-center whitespace-nowrap rounded-full border-2 border-card font-display font-bold shadow-md transition-transform focus-visible:outline-3 focus-visible:outline-offset-1 focus-visible:outline-ink aria-pressed:scale-125 ${label ? "h-8 px-2.5 text-sm" : "size-9 text-base"} ${
        Icon ? "bg-ink text-page" : `${dayColor(day ?? first.days[0])} bg-(--day) text-page`
      }`}
    >
      {Icon ? <Icon size={17} aria-hidden /> : (label ?? first.number)}
      {group.length > 1 && (
        <span
          aria-hidden
          className="absolute -right-2 -top-2 rounded-full bg-card px-1 font-sans text-[11px] leading-4 text-ink shadow"
        >
          +{group.length - 1}
        </span>
      )}
    </button>
  );
}
