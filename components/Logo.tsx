import { WORDMARK_REST, WORDMARK_ROAD_END, roadR } from "@/lib/logo";

/** The app icon. It's decoration: whatever is beside it says Roam. */
export function LogoIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" aria-hidden className={`rounded-[23%] bg-brand ${className}`}>
      <path d={roadR(110)} strokeWidth={13} className={`stroke-page ${lineClass}`} />
    </svg>
  );
}

/** The whole name. Its height comes from className. */
export function Wordmark({ className = "" }: { className?: string }) {
  return (
    <svg
      viewBox={`25 18 ${WORDMARK_ROAD_END + 6 - 25} 67`}
      role="img"
      aria-label="Roam"
      className={className}
    >
      <path d={roadR(WORDMARK_ROAD_END)} strokeWidth={12} className={`stroke-brand ${lineClass}`} />
      <path d={WORDMARK_REST} className="fill-ink" />
    </svg>
  );
}

const lineClass = "fill-none [stroke-linecap:round] [stroke-linejoin:round]";
