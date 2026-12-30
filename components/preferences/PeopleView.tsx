"use client";

import { useState } from "react";
import { Users } from "lucide-react";

import { Avatar } from "@/components/Avatar";

interface Person {
  id: string;
  /** "You" for the viewer. */
  name: string;
  image: string | null;
  /** The name the avatar's initial and color come from. */
  avatarName: string | null;
  answers: React.ReactNode;
}

/**
 * The group's answers and each person's. A phone shows one at a time, picked
 * from a row of faces; wider screens show the group first and everyone side
 * by side below it.
 */
export function PeopleView({ people, everyone }: { people: Person[]; everyone: React.ReactNode }) {
  const [picked, setPicked] = useState<string | null>(null);
  // Someone can leave the trip while their answers are open.
  const current = people.some(({ id }) => id === picked) ? picked : null;
  const shown = (id: string | null) => (current === id ? "" : "hidden md:block");

  return (
    <>
      <div
        role="group"
        aria-label="People"
        className="-mx-4 mb-5 flex gap-1 overflow-x-auto px-3 [scrollbar-width:none] sm:-mx-6 sm:px-5 md:hidden"
      >
        <FaceButton name="Everyone" pressed={current === null} onClick={() => setPicked(null)}>
          <span className="flex size-11 items-center justify-center rounded-full bg-stone-200 text-ink">
            <Users size={20} aria-hidden />
          </span>
        </FaceButton>
        {people.map(({ id, name, image, avatarName }) => (
          <FaceButton
            key={id}
            name={name}
            pressed={current === id}
            onClick={() => setPicked(id)}
          >
            <Avatar name={avatarName} image={image} size={44} />
          </FaceButton>
        ))}
      </div>

      <div className={shown(null)}>{everyone}</div>

      <div className="md:mt-10 md:grid md:grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] md:items-start md:gap-x-8 md:gap-y-10">
        {people.map(({ id, name, image, avatarName, answers }) => (
          <section key={id} aria-label={name} className={`min-w-0 ${shown(id)}`}>
            <h3 className="mb-2 flex items-center gap-3 font-display text-[2rem] font-bold leading-tight md:text-2xl">
              <span className="hidden md:block">
                <Avatar name={avatarName} image={image} size={40} />
              </span>
              <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
            </h3>
            {answers}
          </section>
        ))}
      </div>
    </>
  );
}

function FaceButton({
  name,
  pressed,
  onClick,
  children,
}: {
  name: string;
  pressed: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={pressed}
      aria-label={name}
      className="flex w-[4.75rem] shrink-0 flex-col items-center gap-1.5 rounded-2xl px-1 py-2.5 text-sm font-medium aria-pressed:bg-ink aria-pressed:font-bold aria-pressed:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
    >
      {children}
      {/* First names fit under a face; the full name heads their answers. */}
      <span className="max-w-full truncate">{name.split(" ")[0]}</span>
    </button>
  );
}
