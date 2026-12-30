/** What the plan has to work around, with who said it. Nothing when nobody did. */
export function NeedsList({ needs }: { needs: { userId: string; name: string; notes: string[] }[] }) {
  if (needs.length === 0) return null;
  return (
    <div className="rounded-2xl bg-stone-100 p-5">
      <h3 className="font-display text-xl font-bold text-ember">Keep in mind</h3>
      <ul className="mt-2 divide-y divide-stone-200">
        {needs.map(({ userId, name, notes }) => (
          <li key={userId} className="py-2.5">
            <p className="font-semibold">{name}</p>
            {notes.map((note) => (
              <p key={note} className="mt-0.5 whitespace-pre-line [overflow-wrap:anywhere]">
                {note}
              </p>
            ))}
          </li>
        ))}
      </ul>
    </div>
  );
}
