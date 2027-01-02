import { prisma } from "@/lib/prisma";

/**
 * Changes whenever anything a member can see on a trip does, so an open page
 * can tell that it's out of date (components/trip/LiveUpdates.tsx). Null when
 * the trip is gone or they aren't on it.
 *
 * It's a hash of Postgres's `xmin`, the number of the transaction that last
 * wrote each row, which nothing has to keep up to date: every insert, update
 * and delete changes the set. A table whose rows show up on trip pages belongs
 * in this list.
 */
export async function tripVersion(tripId: string, userId: string): Promise<string | null> {
  const [{ version }] = await prisma.$queryRaw<{ version: string | null }[]>`
    WITH
      trip AS (
        SELECT t.id, t.xmin FROM "Trip" t
        JOIN "TripMember" m ON m."tripId" = t.id AND m."userId" = ${userId}
        WHERE t.id = ${tripId}
      ),
      expense AS (SELECT id, xmin FROM "Expense" WHERE "tripId" IN (SELECT id FROM trip)),
      poll AS (SELECT id, xmin FROM "TripPoll" WHERE "tripId" IN (SELECT id FROM trip)),
      option AS (SELECT id, xmin FROM "PollOption" WHERE "pollId" IN (SELECT id FROM poll)),
      idea AS (SELECT id, xmin FROM "ActivityIdea" WHERE "tripId" IN (SELECT id FROM trip)),
      day AS (SELECT id, xmin FROM "TripDay" WHERE "tripId" IN (SELECT id FROM trip)),
      member AS (SELECT "userId", xmin FROM "TripMember" WHERE "tripId" IN (SELECT id FROM trip)),
      written AS (
        SELECT xmin FROM trip
        UNION ALL SELECT xmin FROM member
        UNION ALL SELECT xmin FROM "TravelProfile" WHERE "userId" IN (SELECT "userId" FROM member)
        UNION ALL SELECT xmin FROM "TripPreference" WHERE "tripId" IN (SELECT id FROM trip)
        UNION ALL SELECT xmin FROM "TripAiSetting" WHERE "tripId" IN (SELECT id FROM trip)
        UNION ALL SELECT xmin FROM "AvailabilityDay" WHERE "tripId" IN (SELECT id FROM trip)
        UNION ALL SELECT xmin FROM day
        UNION ALL SELECT xmin FROM "Activity" WHERE "tripDayId" IN (SELECT id FROM day)
        UNION ALL SELECT xmin FROM idea
        UNION ALL SELECT xmin FROM "ActivityVote" WHERE "ideaId" IN (SELECT id FROM idea)
        UNION ALL SELECT xmin FROM poll
        UNION ALL SELECT xmin FROM option
        UNION ALL SELECT xmin FROM "PollVote" WHERE "optionId" IN (SELECT id FROM option)
        UNION ALL SELECT xmin FROM "PollGuest" WHERE "pollId" IN (SELECT id FROM poll)
        UNION ALL SELECT xmin FROM "PollGuestVote" WHERE "optionId" IN (SELECT id FROM option)
        UNION ALL SELECT xmin FROM "Comment" WHERE "conversationId" IN (
          SELECT id FROM "Conversation" WHERE "tripId" IN (SELECT id FROM trip)
        )
        UNION ALL SELECT xmin FROM "Booking"
          WHERE "tripId" IN (SELECT id FROM trip) AND ("ownerId" IS NULL OR "ownerId" = ${userId})
        UNION ALL SELECT xmin FROM "PackingItem"
          WHERE "tripId" IN (SELECT id FROM trip) AND ("ownerId" IS NULL OR "ownerId" = ${userId})
        UNION ALL SELECT xmin FROM expense
        UNION ALL SELECT xmin FROM "ExpenseSplit" WHERE "expenseId" IN (SELECT id FROM expense)
        UNION ALL SELECT xmin FROM "Settlement" WHERE "tripId" IN (SELECT id FROM trip)
      )
    SELECT md5(string_agg(xmin::text, ',' ORDER BY xmin::text)) AS version FROM written`;
  return version;
}
