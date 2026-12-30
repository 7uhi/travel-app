import type { Tx } from "@/lib/membership";

export const MAX_COMMENT_LENGTH = 1000;
/** Per activity or idea; far more than any group writes. */
export const MAX_COMMENTS = 500;

/**
 * The comments someone hasn't seen: by other people, written after they joined
 * the trip and after the newest one they had on screen.
 */
export function unreadComments<T extends { authorId: string | null; createdAt: Date }>(
  comments: T[],
  reader: { userId: string; joinedAt: Date; readAt?: Date | null },
): T[] {
  const since = Math.max(reader.joinedAt.getTime(), reader.readAt?.getTime() ?? 0);
  return comments.filter(
    ({ authorId, createdAt }) => authorId !== reader.userId && createdAt.getTime() > since,
  );
}

/** A comment's text in pieces, so the web addresses in it can be links. */
export function splitLinks(text: string): { text: string; href: string | null }[] {
  // Punctuation after an address belongs to the sentence.
  return text
    .split(/(https?:\/\/[^\s<>"]*[^\s<>"'.,;:!?)\]])/i)
    .map((piece, index) => ({ text: piece, href: index % 2 === 1 ? piece : null }))
    .filter((piece) => piece.text !== "");
}

/** Deletes a trip's conversations whose activity and idea are gone. */
export async function deleteEmptyConversations(tx: Tx, tripId: string): Promise<void> {
  await tx.conversation.deleteMany({
    where: { tripId, activities: { none: {} }, ideas: { none: {} } },
  });
}
