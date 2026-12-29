const MAX_LINK_LENGTH = 500;

/**
 * A link someone typed, with a scheme so it can be rendered as a safe href.
 * Bare domains are fine ("getyourguide.com"); an empty value is null.
 */
export function parseLink(
  value: string | null | undefined,
): { link: string | null } | { error: string } {
  let link = value?.trim() || null;
  if (!link) return { link };
  if (!/^https?:\/\//i.test(link)) link = `https://${link}`;
  if (link.length > MAX_LINK_LENGTH) {
    return { error: `Link must be ${MAX_LINK_LENGTH} characters or fewer.` };
  }
  return URL.canParse(link) ? { link } : { error: "Link must be a valid URL." };
}

/** "https://www.getyourguide.com/x/y" → "getyourguide.com" */
export function linkLabel(link: string): string {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return "Link";
  }
}
