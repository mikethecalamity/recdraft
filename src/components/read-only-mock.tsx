import { ChipBody } from "@/components/board-editor";
import { overallPick, type BoardShape } from "@/lib/board-edit";
import type { MockPick } from "@/lib/mock";
import { editorData } from "@/lib/mock-editor-data";
import { nameSortOf } from "@/lib/name-sort";
import type { SeasonData } from "@/lib/seasons";

/**
 * Someone's mock draft as a read-only board, like a locked draft: position colors and names, ★ captains,
 * 🔗 package deals, pick numbers. Used by the shared view and by a personal link after the lock.
 */
export function ReadOnlyMock({
  league,
  data,
  saved,
}: {
  league: { name_sort?: string | null };
  data: SeasonData;
  saved: { team_order: string[]; picks: MockPick[] } | null;
}) {
  const mock = editorData(data, nameSortOf(league), saved);
  if (!saved || !mock.initial || !data.teams.length) return <p className="text-neutral-500">No mock draft yet.</p>;
  const order = mock.initial.order;
  const shape: BoardShape = { ...mock.shape, teamCount: order.length };
  const name = new Map(mock.teams.map((t) => [t.id, t.name]));
  const at = new Map<string, string>();
  for (const l of mock.locked) at.set(`${order.indexOf(l.teamId)}:${l.round}`, l.playerId);
  for (const p of mock.initial.picks) at.set(`${order.indexOf(p.teamId)}:${p.round}`, p.playerId);
  const forward = (round: number) => overallPick(shape, { team: 0, round }) < overallPick(shape, { team: order.length - 1, round });

  return (
    <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
      <table className="w-full min-w-max border-separate border-spacing-1">
        <thead>
          <tr>
            <th className="w-8" />
            {order.map((id, i) => (
              <th key={id} className="min-w-[8rem] px-1 pb-1 text-left align-bottom">
                <span className="block text-xs font-normal text-neutral-500">#{i + 1}</span>
                <span className="block truncate text-sm font-bold" title={name.get(id)}>
                  {name.get(id)}
                </span>
              </th>
            ))}
            <th className="w-5" aria-hidden />
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: shape.rounds }, (_, r) => (
            <tr key={r}>
              <th className="pr-1 text-right text-xs font-medium text-neutral-500">R{r + 1}</th>
              {order.map((_, t) => {
                const spot = { team: t, round: r + 1 };
                const id = at.get(`${t}:${r + 1}`);
                const player = id ? mock.players[id] : undefined;
                return (
                  <td key={t} className="p-0 align-top">
                    {player ? (
                      <ChipBody player={player} pick={overallPick(shape, spot)} />
                    ) : (
                      <div className="flex h-14 items-center justify-center rounded-md border border-dashed border-neutral-300 text-xs text-neutral-400 dark:border-neutral-700">
                        #{overallPick(shape, spot)}
                      </div>
                    )}
                  </td>
                );
              })}
              <td
                className="w-5 text-center align-middle text-sm text-neutral-400 dark:text-neutral-600"
                title={forward(r + 1) ? "Picks go left to right" : "Picks go right to left"}
              >
                {forward(r + 1) ? "→" : "←"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
