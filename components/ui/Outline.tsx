/**
 * Stands in for content that's still loading. It waits a moment before it
 * appears (.loading-outline in globals.css), so a fast page doesn't flicker.
 */
export function Outline({
  className = "",
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <p role="status" className="sr-only">
        Loading…
      </p>
      <div aria-hidden className={`loading-outline ${className}`}>
        {children}
      </div>
    </>
  );
}

/** One gray shape in an outline; its size comes from className. */
export function Bone({ className }: { className: string }) {
  return <div className={`bg-stone-100 motion-safe:animate-pulse ${className}`} />;
}
