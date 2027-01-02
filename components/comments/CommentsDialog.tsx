"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Trash2 } from "lucide-react";

import { addComment, deleteComment, openComments } from "@/actions/comments";
import { Avatar } from "@/components/Avatar";
import { LocalTime } from "@/components/polls/LocalTime";
import { Dialog } from "@/components/ui/Dialog";
import { FormError, inputClass, primaryButtonClass } from "@/components/ui/form";
import { MAX_COMMENT_LENGTH, splitLinks } from "@/lib/comments";
import { TRIP_CHANGED } from "@/lib/live-updates";
import type { CommentTarget, TripComment } from "@/types";

const OFFLINE = "Something went wrong. Check your connection and try again.";

/** The conversation about one activity or idea. Opening it marks it read. */
export function CommentsDialog({
  target,
  title,
  isEmpty,
  onClose,
}: {
  target: CommentTarget;
  title: string;
  /** Nobody has written yet, so the cursor starts in the box. */
  isEmpty: boolean;
  onClose: () => void;
}) {
  const [comments, setComments] = useState<TripComment[] | null>(isEmpty ? [] : null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const list = useRef<HTMLDivElement>(null);
  const newest = comments?.at(-1)?.id;
  /** Whether the newest comment is in view, or about to be. */
  const atEnd = useRef(true);

  // Opened once: a refresh of the page behind it passes a new `target` object.
  const opened = useRef(target);
  useEffect(() => {
    let closed = false;
    const load = () =>
      openComments(opened.current)
        .catch(() => ({ success: false as const, error: OFFLINE }))
        .then((result) => {
          if (closed) return;
          if (result.success) setComments((current) => keepNew(result.data, current));
          else setError(result.error);
        });
    void load();
    window.addEventListener(TRIP_CHANGED, load);
    return () => {
      closed = true;
      window.removeEventListener(TRIP_CHANGED, load);
    };
  }, []);

  useEffect(() => {
    const dialog = list.current?.closest("dialog");
    if (!dialog) return;
    const onScroll = () => {
      atEnd.current = dialog.scrollHeight - dialog.scrollTop - dialog.clientHeight < 40;
    };
    dialog.addEventListener("scroll", onScroll, { passive: true });
    return () => dialog.removeEventListener("scroll", onScroll);
  }, []);

  // Follows the conversation, unless someone scrolled up to read.
  useEffect(() => {
    const dialog = list.current?.closest("dialog");
    if (newest && dialog && atEnd.current) dialog.scrollTop = dialog.scrollHeight;
  }, [newest]);

  function send(event: React.FormEvent) {
    event.preventDefault();
    startTransition(async () => {
      const result = await addComment(target, text).catch(() => null);
      if (!result?.success) {
        setError(result?.error ?? OFFLINE);
        return;
      }
      setError(null);
      setText("");
      atEnd.current = true;
      setComments((current) => keepNew(result.data, current));
    });
  }

  function remove(id: string) {
    if (!window.confirm("Delete this comment?")) return;
    startTransition(async () => {
      const result = await deleteComment(id).catch(() => null);
      if (!result?.success) {
        setError(result?.error ?? OFFLINE);
        return;
      }
      setError(null);
      setComments((current) => current && current.filter((comment) => comment.id !== id));
    });
  }

  return (
    <Dialog open onClose={onClose} title="Comments" description={title}>
      <div
        ref={list}
        // Reading comes first, without a phone's keyboard in the way.
        {...(!isEmpty && { "data-autofocus": true, tabIndex: -1 })}
        className="outline-none"
      >
        {comments === null ? (
          !error && <p className="text-sm text-stone-600">Loading comments…</p>
        ) : comments.length === 0 ? (
          <p className="text-sm text-stone-600">
            No comments yet. Everyone on the trip can read and write here.
          </p>
        ) : (
          <ul className="space-y-5">
            {comments.map((comment) => (
              <CommentItem
                key={comment.id}
                comment={comment}
                onDelete={comment.canDelete && !pending ? () => remove(comment.id) : undefined}
              />
            ))}
          </ul>
        )}
      </div>

      <form
        onSubmit={send}
        className="sticky bottom-0 -mx-6 -mb-6 mt-3 space-y-3 bg-page px-6 pb-6 pt-3"
      >
        <FormError message={error} />
        <textarea
          aria-label="Your comment"
          placeholder="Write a comment"
          rows={2}
          required
          maxLength={MAX_COMMENT_LENGTH}
          value={text}
          onChange={(event) => setText(event.target.value)}
          className={`${inputClass} resize-none`}
        />
        <div className="flex justify-end">
          <button type="submit" disabled={pending || !text.trim()} className={primaryButtonClass}>
            Send
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** "New" stays on a comment while the dialog is open, though it's read by now. */
function keepNew(comments: TripComment[], before: TripComment[] | null): TripComment[] {
  const marked = new Set(before?.filter((comment) => comment.isNew).map(({ id }) => id));
  return comments.map((comment) =>
    marked.has(comment.id) ? { ...comment, isNew: true } : comment,
  );
}

function CommentItem({ comment, onDelete }: { comment: TripComment; onDelete?: () => void }) {
  const name = comment.author?.name ?? "A member";
  return (
    <li className="flex gap-3">
      <Avatar name={name} image={comment.author?.image} size={32} />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
          <span className="min-w-0 font-semibold [overflow-wrap:anywhere]">{name}</span>
          <span className="text-xs text-stone-600">
            <LocalTime iso={comment.createdAt} />
          </span>
          {comment.isNew && <span className="text-xs font-semibold text-magenta">New</span>}
        </p>
        <p className="mt-0.5 whitespace-pre-line text-sm [overflow-wrap:anywhere]">
          {splitLinks(comment.text).map((piece, index) =>
            piece.href ? (
              <a
                key={index}
                href={piece.href}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="text-brand underline underline-offset-2"
              >
                {piece.text}
              </a>
            ) : (
              piece.text
            ),
          )}
        </p>
      </div>
      {onDelete && (
        <button
          type="button"
          onClick={onDelete}
          aria-label={`Delete ${name}'s comment`}
          className="-mr-1.5 shrink-0 self-start rounded-full p-1.5 text-stone-500 transition-colors hover:bg-stone-200 hover:text-ink"
        >
          <Trash2 size={15} aria-hidden />
        </button>
      )}
    </li>
  );
}
