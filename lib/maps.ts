/** OpenFreeMap draws the trip map: free, without a key or a limit. */
export const MAP_TILES_ORIGIN = "https://tiles.openfreemap.org";

/**
 * What to search a map for to find a place typed as free text. A bare "Central
 * Market" could be anywhere, so it's searched together with the trip's
 * destination. Text with a comma already reads as an address ("JFK Airport,
 * New York") and is searched as written, as is a place that names the
 * destination itself.
 */
export function placeQuery(locationName: string, destination: string | null): string {
  const place = locationName.trim();
  const near = destination?.trim() ?? "";
  const city = near.split(",")[0].trim().toLowerCase();
  const specific =
    city === "" || place.includes(",") || place.toLowerCase().includes(city);
  return specific ? place : `${place}, ${near}`;
}

/** A Google Maps search for a place typed as free text. */
export function mapsSearchUrl(locationName: string, destination: string | null): string {
  const query = placeQuery(locationName, destination);
  return `https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query })}`;
}
