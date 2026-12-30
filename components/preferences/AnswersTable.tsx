import { Heart, X } from "lucide-react";

import { Avatar } from "@/components/Avatar";
import { ANSWER_LABELS, type AnswerNote, type PersonAnswers } from "@/lib/person-answers";

interface Column {
  id: string;
  name: string;
  image: string | null;
  /** The name the avatar's initial and color come from. */
  avatarName: string | null;
  answers: PersonAnswers;
}

/** Everyone's answers against each other, a column per person. For wide screens. */
export function AnswersTable({ people }: { people: Column[] }) {
  // One or two wide columns fit several interests on a line.
  const roomy = people.length < 3;
  const notes = (key: "needs" | "forThisTrip", color: string) =>
    labels(people.map(({ answers }) => answers[key])).map((label) => ({
      label,
      color,
      cell: ({ [key]: list }: PersonAnswers) => {
        const text = list.find((note: AnswerNote) => note.label === label)?.text;
        return text && <span className="whitespace-pre-line [overflow-wrap:anywhere]">{text}</span>;
      },
    }));

  const rows: {
    label: string;
    color?: string;
    cell: (answers: PersonAnswers) => React.ReactNode;
  }[] = [
    ...labels(people.map(({ answers }) => answers.basics)).map((label) => ({
      label,
      cell: ({ basics }: PersonAnswers) => {
        const answer = basics.find((basic) => basic.label === label);
        return (
          answer && (
            <>
              <span className="font-semibold">{answer.value}</span>
              {answer.onlyHere && (
                <span className="block text-sm text-stone-600">Just this trip</span>
              )}
            </>
          )
        );
      },
    })),
    {
      label: "Loves",
      color: "text-leaf",
      cell: ({ loves }) => loves.length > 0 && <Interests names={loves} loved inline={roomy} />,
    },
    {
      label: "Would skip",
      cell: ({ skips }) => skips.length > 0 && <Interests names={skips} inline={roomy} />,
    },
    ...notes("needs", "text-ember"),
    ...notes("forThisTrip", "text-magenta"),
  ];

  return (
    // Focusable, so a wide group can be scrolled with the keyboard. Relative, so
    // the screen reader text in it scrolls too instead of widening the page.
    <div role="region" aria-label="Everyone's answers" tabIndex={0} className="relative overflow-x-auto">
      <table
        className="w-full table-fixed text-left"
        style={{ minWidth: `${8 + people.length * 9}rem` }}
      >
        <thead>
          <tr className="border-b border-stone-200">
            <td className="w-32" />
            {people.map(({ id, name, image, avatarName }) => (
              <th key={id} scope="col" className="px-3 pb-3 align-bottom">
                <span className="flex items-center gap-2.5 font-display text-lg font-bold leading-tight">
                  <Avatar name={avatarName} image={image} size={36} />
                  <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-stone-200">
          {rows.map(({ label, color = "text-stone-600", cell }) => {
            const cells = people.map(({ id, answers }) => ({ id, content: cell(answers) }));
            return (
              <tr key={label}>
                <th
                  scope="row"
                  className={`py-3 pr-3 align-top text-[0.95rem] font-medium ${color}`}
                >
                  {label}
                </th>
                {cells.map(({ id, content }) => (
                  <td key={id} className="px-3 py-3 align-top">
                    {content || (
                      <span className="text-stone-500">
                        <span aria-hidden>–</span>
                        <span className="sr-only">No answer</span>
                      </span>
                    )}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Every label anyone has, in the order they're shown. */
function labels(lists: { label: string }[][]): string[] {
  const all = lists.flat().map(({ label }) => label);
  return ANSWER_LABELS.filter((label) => all.includes(label));
}

function Interests({
  names,
  loved = false,
  inline,
}: {
  names: string[];
  loved?: boolean;
  inline: boolean;
}) {
  const Icon = loved ? Heart : X;
  return (
    <ul className={`flex gap-1.5 ${inline ? "flex-wrap gap-x-5" : "flex-col"}`}>
      {names.map((name) => (
        <li key={name} className="flex items-start gap-1.5">
          <Icon
            size={15}
            aria-hidden
            className={`mt-1 shrink-0 ${loved ? "fill-current text-leaf" : "text-stone-600"}`}
          />
          <span className={loved ? "font-semibold" : "text-stone-600"}>{name}</span>
        </li>
      ))}
    </ul>
  );
}
