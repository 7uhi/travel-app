import { SetDestinationButton } from "@/components/trip/SetDestinationButton";
import {
  BUDGET_LABELS,
  CLIMATE_LABELS,
  INTEREST_LABELS,
  LODGING_LABELS,
  PACE_LABELS,
  REGION_LABELS,
} from "@/lib/preference-questions";
import type {
  GroupProfile,
  GroupTripPreference,
} from "@/lib/preferences";

/**
 * What the group agrees on. Budget shows the lowest tier anyone chose, because
 * it's a constraint rather than a taste — a plan above it leaves someone out.
 */
export function GroupConsensusPanel({
  group,
  groupTrip,
  memberCount,
  destinationUndecided,
  setDestinationFor = null,
  tripConflicts = [],
}: {
  group: GroupProfile;
  groupTrip: GroupTripPreference;
  memberCount: number;
  destinationUndecided: boolean;
  /** Set when the viewer may edit the trip, so they can act on the answers. */
  setDestinationFor?: { tripId: string; title: string } | null;
  /**
   * From findTripConflicts: lets the panel tell "nobody answered" apart from
   * "no single option works for everyone" per dimension, instead of hiding
   * a disagreed-on climate behind an agreed (or disagreed) region.
   */
  tripConflicts?: { kind: string }[];
}) {
  const regionConflict = tripConflicts.some((c) => c.kind === "region");
  const climateConflict = tripConflicts.some((c) => c.kind === "climate");
  // What most people are into comes first, then how much they love it.
  const liked = group.interests
    .filter((i) => !i.vetoed && i.score > 0)
    .sort((a, b) => b.voterCount - a.voterCount || b.score - a.score);

  return (
    <div className="rounded-2xl bg-stone-100 p-5">
      <h3 className="font-display text-xl font-bold text-leaf">What the group agrees on</h3>
      <p className="mt-1 text-sm text-stone-600">
        {group.answeredCount} of {memberCount} answered
      </p>

      {group.answeredCount === 0 ? (
        <p className="mt-4 text-sm text-stone-600">
          No answers yet. They show up here as people add them.
        </p>
      ) : (
        <>
          {liked.length > 0 && (
            <ul className="mt-2 divide-y divide-stone-200">
              {liked.slice(0, 5).map((interest) => (
                <li
                  key={interest.tag}
                  className="flex items-baseline justify-between gap-3 py-2.5"
                >
                  <span className="font-semibold">
                    {INTEREST_LABELS[interest.tag]}
                  </span>
                  <span className="shrink-0 text-sm text-stone-600">
                    {/* Anything with a veto is under "Keep off the plan". */}
                    {interest.voterCount} into it
                  </span>
                </li>
              ))}
            </ul>
          )}

          {group.interests.some((i) => i.vetoed) && (
            <p className="mt-2 text-sm text-stone-600">
              Keep off the plan:{" "}
              {group.interests
                .filter((i) => i.vetoed)
                .map((i) => INTEREST_LABELS[i.tag])
                .join(", ")}
            </p>
          )}

          {/* The read-back labels name their own field ("Relaxed pace",
              "Mid-range budget"), so these read as plain lines rather than
              label/value rows that would say it twice. */}
          {(group.pace || group.budgetTier || group.lodgingStyle) && (
            <ul className="mt-3 space-y-1.5 border-t border-stone-200 pt-3 text-ink">
              {group.pace && <li>{PACE_LABELS[group.pace]}</li>}
              {group.budgetTier && (
                <li>
                  {BUDGET_LABELS[group.budgetTier]}{" "}
                  <span className="whitespace-nowrap text-stone-600">
                    (lowest answer)
                  </span>
                </li>
              )}
              {group.lodgingStyle && (
                <li>
                  <span className="text-stone-600">Stays:</span>{" "}
                  {LODGING_LABELS[group.lodgingStyle]}
                </li>
              )}
            </ul>
          )}
        </>
      )}

      {destinationUndecided && (
        <div className="mt-4 border-t border-stone-200 pt-4">
          <p className="text-sm font-semibold text-ink">
            Where to go
          </p>
          {groupTrip.answeredCount === 0 ? (
            <p className="mt-2 text-sm text-stone-600">
              No one has said where they&apos;re up for going yet.
            </p>
          ) : (
            <>
              {groupTrip.regions.length > 0 ? (
                <dl className="mt-2 space-y-1.5 text-sm">
                  <Row label="Region">
                    {groupTrip.regions
                      .map((region) => REGION_LABELS[region])
                      .join(" / ")}
                  </Row>
                </dl>
              ) : regionConflict ? (
                <p className="mt-2 text-sm text-stone-600">
                  No region works for everyone yet. Sort this out before
                  picking a place.
                </p>
              ) : (
                <p className="mt-2 text-sm text-stone-600">
                  No one has said where they&apos;re up for going yet.
                </p>
              )}
              {groupTrip.climates.length > 0 ? (
                <dl className="mt-2 space-y-1.5 text-sm">
                  <Row label="Climate">
                    {groupTrip.climates
                      .map((climate) => CLIMATE_LABELS[climate])
                      .join(" / ")}
                  </Row>
                </dl>
              ) : (
                climateConflict && (
                  <p className="mt-2 text-sm text-stone-600">
                    No climate works for everyone yet. Sort this out before
                    picking a place.
                  </p>
                )
              )}
              {groupTrip.maxTravelHours !== null && (
                <dl className="mt-2 space-y-1.5 text-sm">
                  <Row label="Max travel">
                    {groupTrip.maxTravelHours}h{" "}
                    <span className="whitespace-nowrap text-stone-600">
                      (strictest answer)
                    </span>
                  </Row>
                </dl>
              )}
            </>
          )}
          {setDestinationFor && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white p-3">
              <p className="text-xs text-stone-600">
                Agreed on a place? Set it so the plan can start.
              </p>
              <SetDestinationButton
                tripId={setDestinationFor.tripId}
                title={setDestinationFor.title}
                tone="panel"
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function Row({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-stone-600">{label}</dt>
      <dd className="text-right text-ink">{children}</dd>
    </div>
  );
}
