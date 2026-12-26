/** The most rows the database returns for one read (Supabase's default, also in supabase/config.jsonc) */
export const PAGE = 1000;

/**
 * Every row of a read that can pass 1,000: past that, the database leaves rows out without saying so. Give the read a
 * full order, so pages don't overlap: `allRows((from, to) => db.from("players").select("id").order("id").range(from, to))`.
 * One request while everything fits on a page. `max` stops a read that could grow without end. The pages are separate
 * reads: a change saved between two of them can be missed until the next load.
 */
export async function allRows<T, E>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: E | null }>,
  max = Infinity,
): Promise<{ data: T[] | null; error: E | null }> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + PAGE - 1);
    if (error || !data) return { data: null, error };
    rows.push(...data);
    if (data.length < PAGE || rows.length >= max) return { data: rows, error: null };
  }
}
