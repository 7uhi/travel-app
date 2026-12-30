"use client";

import { useState } from "react";

import { Avatar } from "@/components/Avatar";
import { MembersDialog } from "@/components/trip/MembersDialog";
import type { TripFace, TripHeaderData } from "@/types";

const MAX_FACES = 4;

/** The members' faces in the trip header, which open the member list. */
export function MembersButton({ trip }: { trip: TripHeaderData }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`${trip.memberCount} ${trip.memberCount === 1 ? "member" : "members"}`}
        className="flex min-h-10 items-center rounded-full"
      >
        <Faces members={trip.members} />
      </button>
      {open && <MembersDialog tripId={trip.id} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Overlapping avatars, the first few of a big group. */
export function Faces({ members }: { members: TripFace[] }) {
  // One more than fits takes the same room as a "+1".
  const shown = members.length > MAX_FACES + 1 ? members.slice(0, MAX_FACES) : members;
  const hidden = members.length - shown.length;
  return (
    <span className="flex pl-2">
      {shown.map((member) => (
        <span key={member.id} className="-ml-2 rounded-full ring-2 ring-white">
          <Avatar name={member.name} image={member.image} size={32} />
        </span>
      ))}
      {hidden > 0 && (
        <span
          aria-hidden
          className="-ml-2 flex h-8 min-w-8 items-center justify-center rounded-full bg-stone-200 px-1.5 text-xs font-bold ring-2 ring-white"
        >
          +{hidden}
        </span>
      )}
    </span>
  );
}
