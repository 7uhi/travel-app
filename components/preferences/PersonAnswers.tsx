import { Heart, X } from "lucide-react";

import type { AnswerNote, PersonAnswers as Answers } from "@/lib/person-answers";

/** One member's answers, read only, as a phone shows them. */
export function PersonAnswers({ answers }: { answers: Answers }) {
  const { basics, loves, skips, needs, forThisTrip } = answers;
  return (
    <div className="space-y-6">
      {basics.length > 0 && (
        <dl>
          {basics.map(({ label, value, onlyHere }) => (
            <div
              key={label}
              className="flex items-baseline justify-between gap-4 border-b border-stone-200 py-2.5"
            >
              <dt className="text-stone-600">{label}</dt>
              <dd className="min-w-0 text-right font-semibold">
                {value}
                {onlyHere && (
                  <span className="block text-sm font-normal text-stone-600">Just this trip</span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {loves.length > 0 && (
        <section>
          <h4 className="mb-2 font-bold text-leaf">Loves</h4>
          <ul className="flex flex-wrap gap-2">
            {loves.map((interest) => (
              <li
                key={interest}
                className="flex min-h-9 items-center gap-1.5 rounded-full bg-leaf px-3.5 text-[0.95rem] font-semibold text-page"
              >
                <Heart size={15} aria-hidden className="fill-current" />
                {interest}
              </li>
            ))}
          </ul>
        </section>
      )}

      {skips.length > 0 && (
        <section>
          <h4 className="mb-2 font-bold">Would skip</h4>
          <ul className="flex flex-wrap gap-2">
            {skips.map((interest) => (
              <li
                key={interest}
                className="flex min-h-9 items-center gap-1.5 rounded-full border-2 border-stone-200 px-3 text-[0.95rem] font-semibold text-stone-600"
              >
                <X size={15} aria-hidden />
                {interest}
              </li>
            ))}
          </ul>
        </section>
      )}

      <Notes title="Needs" color="text-ember" notes={needs} />
      <Notes title="For this trip" color="text-magenta" notes={forThisTrip} />
    </div>
  );
}

function Notes({ title, color, notes }: { title: string; color: string; notes: AnswerNote[] }) {
  if (notes.length === 0) return null;
  return (
    <section>
      <h4 className={`mb-1.5 font-bold ${color}`}>{title}</h4>
      <dl className="space-y-2.5">
        {notes.map(({ label, text }) => (
          <div key={label}>
            <dt className="text-sm text-stone-600">{label}</dt>
            <dd className="whitespace-pre-line [overflow-wrap:anywhere]">{text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
