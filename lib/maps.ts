/**
 * A Google Maps search for a place typed as free text. Maps guesses from the
 * viewer's own surroundings, so a bare "Central Market" is searched together
 * with the trip's destination. Text with a comma already reads as an address
 * ("JFK Airport, New York") and is searched as written, as is a place that
 * names the destination itself.
 */
export function mapsSearchUrl(
  locationName: string,
  destination: string | null,
): string {
  const place = locationName.trim();
  const near = destination?.trim() ?? "";
  const city = near.split(",")[0].trim().toLowerCase();
  const specific =
    city === "" || place.includes(",") || place.toLowerCase().includes(city);
  const query = specific ? place : `${place}, ${near}`;
  return `https://www.google.com/maps/search/?${new URLSearchParams({ api: "1", query })}`;
}
