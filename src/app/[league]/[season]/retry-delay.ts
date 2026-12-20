/** How long to wait before asking again after `failures` answers in a row went missing (1 = the first). */
export function retryDelay(failures: number, random: number): number {
  // 2s, 4s, 8s, 16s, then 30s, each stretched by up to 50% so screens don't retry in step
  return Math.min(30_000, 2_000 * 2 ** Math.min(Math.max(failures, 1) - 1, 5) * (1 + random / 2));
}
