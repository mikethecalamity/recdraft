"use client";

import { Icon } from "@/components/icon";
import type { BoardCell } from "@/lib/board";
import type { BoardData, BoardPlayer } from "@/lib/board-data";
import { dealTitle } from "./board-logic";
import { TeamName, type ColorOf } from "./board-shared";

export function Grid({
  board,
  data,
  colorOf,
  onOpen,
  preview,
  online,
}: {
  board: NonNullable<BoardData["board"]>;
  data: BoardData;
  colorOf: ColorOf;
  onOpen: (id: string) => void;
  preview: boolean;
  /** Live draft: teams whose captain has the board open */
  online?: Set<string>;
}) {
  const teamById = new Map(data.teams.map((t) => [t.id, t]));
  return (
    <div className="-mx-3 overflow-x-auto px-3 sm:mx-0 sm:px-0">
      <table className="w-full min-w-max border-separate border-spacing-1 lg:min-w-0 lg:table-fixed">
        <thead>
          <tr>
            <th className="sticky left-0 z-10 w-10 bg-white dark:bg-neutral-950" />
            {board.teamOrder.map((id, i) => {
              const team = teamById.get(id)!;
              if (preview) {
                // No draft order yet: columns aren't anyone's until it's set
                return (
                  <th key={id} className="min-w-[8.5rem] px-1 pb-1 text-left align-bottom">
                    <span className="block text-sm font-bold text-neutral-400 lg:text-base">Team {i + 1}</span>
                  </th>
                );
              }
              return (
                <th key={id} className="min-w-[8.5rem] px-1 pb-1 text-left align-bottom">
                  <span className="block text-xs font-normal text-neutral-500">
                    {preview ? "\u00a0" : `#${board.teamOrder.indexOf(id) + 1}`}
                  </span>
                  <span className="flex min-w-0 items-center gap-1.5">
                    {online && (
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${online.has(id) ? "bg-emerald-500" : "border border-neutral-400 dark:border-neutral-600"}`}
                        title={online.has(id) ? "Captain is connected" : "Captain isn't connected"}
                        aria-label={online.has(id) ? "Captain connected" : "Captain not connected"}
                      />
                    )}
                    <span className="min-w-0">
                      <TeamName data={data} team={team} className="text-sm font-bold lg:text-base" />
                    </span>
                  </span>
                </th>
              );
            })}
            <th className="w-5" aria-hidden />
          </tr>
        </thead>
        <tbody>
          {board.grid.map((row, r) => (
            <tr key={r}>
              <th className="sticky left-0 z-10 bg-white pr-1 text-right text-xs font-medium text-neutral-500 dark:bg-neutral-950">
                R{r + 1}
              </th>
              {row.map((cell) => (
                <td key={cell.overall} className="p-0 align-top">
                  <Cell
                    cell={cell}
                    player={cell.playerId ? data.players[cell.playerId] : undefined}
                    color={colorOf(cell.playerId)}
                    position={
                      cell.playerId ? data.positions.find((p) => p.id === data.players[cell.playerId!]?.positionId)?.name : undefined
                    }
                    traded={!!cell.playerId && !!data.currentTeam[cell.playerId] && data.currentTeam[cell.playerId] !== cell.teamId}
                    onOpen={onOpen}
                    preview={preview}
                    dealWith={dealTitle(data, cell.teamId)}
                  />
                </td>
              ))}
              <td
                className="w-5 text-center align-middle text-sm text-neutral-400 dark:text-neutral-600"
                title={row[0].overall < row[row.length - 1].overall ? "Picks go left to right" : "Picks go right to left"}
              >
                {preview ? "" : row[0].overall < row[row.length - 1].overall ? "→" : "←"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Cell({
  cell,
  player,
  color,
  position,
  traded,
  onOpen,
  preview,
  dealWith,
}: {
  /** Tooltip for a package deal ("Package deal with …") */
  dealWith: string;
  cell: BoardCell;
  player?: BoardPlayer;
  color?: string;
  position?: string;
  traded: boolean;
  onOpen: (id: string) => void;
  preview: boolean;
}) {
  const onClock = cell.onClock && !preview;
  if (!player) {
    return (
      <div
        className={`flex h-14 items-center justify-center rounded-md border text-xs lg:h-16 ${
          onClock
            ? "animate-pulse border-2 border-emerald-500 bg-emerald-50 font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300"
            : "border-dashed border-neutral-200 text-neutral-300 dark:border-neutral-800 dark:text-neutral-700"
        }`}
      >
        {onClock ? "On the clock" : preview ? "" : `#${cell.overall}`}
      </div>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onOpen(player.id)}
      className={`relative flex h-14 w-full flex-col justify-center rounded-md border border-neutral-200 px-2 text-left transition hover:brightness-110 dark:border-neutral-800 lg:h-16 ${
        cell.marker === "captain" ? "ring-2 ring-inset ring-amber-500" : ""
      } ${cell.pending ? "animate-pulse opacity-70" : ""}`}
      style={color ? { backgroundColor: `${color}2e`, borderLeft: `4px solid ${color}` } : undefined}
    >
      {/* Top-right corner: ★ captain / 🔗 package deal, otherwise the pick number. Captains get a gold ring like the star. */}
      <span className="absolute right-1 top-0.5 flex items-center gap-1 text-[11px] leading-tight">
        {cell.marker ? (
          <span title={cell.marker === "captain" ? "Captain" : dealWith} className="text-xs">
            {cell.marker === "captain" ? <span className="text-amber-500">★</span> : <Icon name="link" label={dealWith} />}
          </span>
        ) : (
          <>
            {player.partner ? (
              <span title={`Package deal with ${player.partner}`} className="text-xs">
                <Icon name="link" label={`Package deal with ${player.partner}`} />
              </span>
            ) : (
              <span className="text-neutral-500">#{cell.overall}</span>
            )}
          </>
        )}
      </span>
      <span className="truncate pr-8 text-sm font-semibold leading-tight lg:text-base">{player.name}</span>
      <span className="truncate text-[11px] text-neutral-500">
        {position}
        {traded && `${position ? " · " : ""}traded`}
      </span>
    </button>
  );
}
