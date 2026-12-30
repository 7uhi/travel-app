/** Shared facts for the privacy policy and terms pages. */

/** Shown at the top of both pages; change it whenever either page changes. */
export const LEGAL_LAST_UPDATED = "December 30, 2026";

/** Promised in the privacy policy: AI suggestions stay off until this day. */
export const AI_EARLIEST_START = "January 12, 2027";

/**
 * Signed-in people see a notice about the last significant change to the
 * policy until this moment (components/legal/PolicyNotice.tsx).
 */
export const POLICY_NOTICE_UNTIL = new Date("2027-01-31T00:00:00Z");

export const MINIMUM_AGE = 13;

/**
 * Public address for privacy requests and questions about the terms. Production
 * builds refuse to run without it (vercel-build.sh), so the live pages always
 * name a real address; locally it may be unset.
 */
export function contactEmail(): string | null {
  return process.env.CONTACT_EMAIL?.trim() || null;
}
