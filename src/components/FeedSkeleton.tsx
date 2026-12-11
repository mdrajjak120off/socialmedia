export function FeedSkeleton({ count = 3 }: { count?: number }) {
  return (
    <div className="space-y-4" aria-label="Loading posts">
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className="rounded-3xl bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-4 sm:p-5 animate-pulse"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-zinc-200 dark:bg-zinc-800 shrink-0" />
            <div className="space-y-2 flex-1">
              <div className="h-3.5 w-32 rounded-md bg-zinc-200 dark:bg-zinc-800" />
              <div className="h-2.5 w-20 rounded-md bg-zinc-100 dark:bg-zinc-800/70" />
            </div>
          </div>
          <div className="mt-4 space-y-2">
            <div className="h-3.5 w-5/6 rounded-md bg-zinc-200 dark:bg-zinc-800" />
            <div className="h-3.5 w-2/3 rounded-md bg-zinc-100 dark:bg-zinc-800/70" />
          </div>
          {index % 2 === 0 && (
            <div className="mt-4 w-full aspect-[4/3] rounded-2xl bg-zinc-100 dark:bg-zinc-800/60" />
          )}
          <div className="mt-4 pt-3 border-t border-zinc-100 dark:border-zinc-800/80 flex items-center gap-6">
            <div className="h-4 w-14 rounded-md bg-zinc-100 dark:bg-zinc-800" />
            <div className="h-4 w-16 rounded-md bg-zinc-100 dark:bg-zinc-800" />
          </div>
        </div>
      ))}
    </div>
  );
}
