import { fitMock, mockBoard, type MockPick } from "@/lib/mock";
import { playerName, type SeasonData } from "@/lib/seasons";

/** Someone's mock draft as a read-only board (their link after the lock, and the shared view) */
export function ReadOnlyMock({ data, saved }: { data: SeasonData; saved: { team_order: string[]; picks: MockPick[] } | null }) {
  if (!saved || !data.teams.length) {
    return <p className="text-neutral-500">No mock draft yet.</p>;
  }
  const board = mockBoard(data.setup, fitMock(data.setup, { order: saved.team_order, picks: saved.picks }));
  const teamName = new Map(data.teams.map((t) => [t.id, t.name]));
  return (
    <div className="space-y-3">
      <div className="-mx-4 overflow-x-auto px-4">
        <table className="min-w-max border-separate border-spacing-1 text-sm">
          <thead>
            <tr>
              <th />
              {board.grid[0]?.map((c) => (
                <th key={c.teamId} className="min-w-[7rem] px-1 text-left font-semibold">
                  {teamName.get(c.teamId) ?? ""}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {board.grid.map((row, r) => (
              <tr key={r}>
                <th className="pr-1 text-right text-xs font-medium text-neutral-500">R{r + 1}</th>
                {row.map((c) => (
                  <td key={c.teamId} className="rounded-md border border-neutral-200 px-2 py-1.5 dark:border-neutral-800">
                    {c.playerId ? playerName(data.players.get(c.playerId)) : <span className="text-neutral-400">#{c.overall}</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
