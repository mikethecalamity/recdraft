"use client";

/** "Which round for Sam?": a package-deal partner's round, like the real draft asks an admin */
export function DealRoundPrompt({
  partner,
  team,
  rounds,
  onChoose,
  onCancel,
}: {
  partner: string;
  team: string;
  rounds: { round: number; blocked: boolean; bumps?: string }[];
  onChoose: (round: number) => void;
  onCancel: () => void;
}) {
  const open = rounds.filter((r) => !r.blocked);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-4 sm:items-center" onClick={onCancel}>
      <div
        role="dialog"
        aria-label={`Round for ${partner}`}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-5 shadow-xl dark:bg-neutral-900"
      >
        <div className="space-y-1">
          <h2 className="font-semibold">Which round for {partner}?</h2>
          <p className="text-sm text-neutral-500">
            {partner} is in a package deal, so they join {team} too.
          </p>
        </div>
        {open.length ? (
          // Rows split evenly (never one round alone on a line)
          <div
            className="grid gap-2"
            style={{ gridTemplateColumns: `repeat(${Math.ceil(open.length / Math.ceil(open.length / 4))}, minmax(0, 1fr))` }}
          >
            {open.map((r) => (
              <button
                key={r.round}
                type="button"
                onClick={() => onChoose(r.round)}
                title={r.bumps ? `${r.bumps} goes back to Undrafted` : undefined}
                className="rounded-lg border border-neutral-300 px-2 py-2 text-sm font-medium hover:border-emerald-500 hover:bg-emerald-50 dark:border-neutral-700 dark:hover:bg-emerald-950/40"
              >
                Round {r.round}
                {r.bumps && <span className="block truncate text-[11px] font-normal text-neutral-500">swap out {r.bumps}</span>}
              </button>
            ))}
          </div>
        ) : (
          <p className="text-sm text-red-600 dark:text-red-400">
            {team} has no open round for {partner}.
          </p>
        )}
        <div className="flex justify-end">
          <button type="button" onClick={onCancel} className="rounded-lg px-3 py-2 text-sm hover:bg-neutral-100 dark:hover:bg-neutral-800">
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
