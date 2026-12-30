import { INTEREST_LABELS } from "@/lib/preference-questions";
import { describeConflict } from "@/lib/preference-summary";
import type { PreferenceConflict } from "@/lib/preferences";

/**
 * Where the group genuinely disagrees, most severe first. Surfacing this
 * before the trip is the point — it's cheaper to settle now than on day three.
 */
export function ConflictList({
  conflicts,
  names,
  youId,
}: {
  conflicts: PreferenceConflict[];
  /** userId → display name, for naming who sits on each side. */
  names: Map<string, string>;
  youId: string | null;
}) {
  if (conflicts.length === 0) return null;

  return (
    <div className="rounded-2xl bg-stone-100 p-5">
      <h3 className="font-display text-xl font-bold text-magenta">Worth talking about</h3>
      <ul className="mt-2 divide-y divide-stone-200">
        {conflicts.map((conflict) => (
          <li key={`${conflict.kind}-${conflict.tag ?? ""}`} className="py-2.5">
            <p className="font-semibold">{title(conflict)}</p>
            <p>{describeConflict(conflict, names, youId)}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function title(conflict: PreferenceConflict): string {
  switch (conflict.kind) {
    case "interest":
      return conflict.tag ? INTEREST_LABELS[conflict.tag] : "An activity";
    case "pace":
      return "How packed the days are";
    case "budget":
      return "How much to spend";
    case "dayRhythm":
      return "Early starts or late nights";
    case "region":
      return "Where to go";
    case "climate":
      return "What weather to go for";
  }
}
