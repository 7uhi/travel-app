"use client";

import { useState } from "react";
import { MessageCircle } from "lucide-react";

import { CommentsDialog } from "@/components/comments/CommentsDialog";
import type { CommentCount, CommentTarget } from "@/types";

/** Opens the comments on an activity or idea. The caller styles it, also for unread ones. */
export function CommentsButton({
  target,
  title,
  count = { total: 0, unread: 0 },
  className,
}: {
  target: CommentTarget;
  title: string;
  count?: CommentCount;
  className: string;
}) {
  const [open, setOpen] = useState(false);
  const { total, unread } = count;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Comments on ${title}${
          total > 0 ? `, ${total}${unread > 0 ? `, ${unread} new` : ""}` : ""
        }`}
        className={className}
      >
        <MessageCircle size={16} aria-hidden className="shrink-0" />
        {total > 0 && <span className="text-sm font-semibold tabular-nums">{total}</span>}
      </button>
      {open && (
        <CommentsDialog
          target={target}
          title={title}
          isEmpty={total === 0}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
