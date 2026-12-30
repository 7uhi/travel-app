export const bottomBarItemClass =
  "flex w-full flex-col items-center gap-1 rounded-xl py-1.5 text-xs font-medium text-stone-600 aria-[current=page]:font-bold aria-[current=page]:text-ink";

/**
 * A phone's main navigation, fixed to the bottom of the screen. Its children
 * are `li`s; the page needs bottom padding (pb-28) so nothing ends up behind it.
 */
export function BottomBar({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <nav
      aria-label={label}
      className="fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-page px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-1.5 md:hidden"
    >
      <ul className="mx-auto flex max-w-lg">{children}</ul>
    </nav>
  );
}
