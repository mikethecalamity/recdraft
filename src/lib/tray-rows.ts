/** Fewest rows where every group's columns fit across (each group gets at least one column) */
export function trayRows(sizes: number[], columns: number): number {
  const most = Math.max(1, ...sizes);
  for (let rows = 1; rows <= most; rows++) {
    if (sizes.reduce((n, size) => n + Math.ceil(size / rows), 0) <= columns) return rows;
  }
  return most;
}
