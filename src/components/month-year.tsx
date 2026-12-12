const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const box = "rounded-lg border border-neutral-300 bg-white px-3 py-2 text-base dark:border-neutral-700 dark:bg-neutral-900";

/**
 * Month + year dropdowns (Safari has no <input type="month">). Submits
 * <name>_month and <name>_year. Years run from two ahead of `currentYear`
 * back to 2000, newest first.
 */
export function MonthYear({
  name,
  label,
  value,
  currentYear,
}: {
  name: string;
  label: string;
  value?: string | null;
  /** Passed in (not read here) so pages decide when the clock is read */
  currentYear: number;
}) {
  const [y, m] = value ? value.split("-").map(Number) : [undefined, undefined];
  const years = Array.from({ length: currentYear + 2 - 2000 + 1 }, (_, i) => currentYear + 2 - i);
  if (y && !years.includes(y)) years.push(y);
  return (
    // Month and year save together (autosave forms wait until you leave both)
    <fieldset className="space-y-1" data-save-on-leave>
      <legend className="text-sm font-medium">{label}</legend>
      <div className="flex gap-2">
        <select name={`${name}_month`} defaultValue={m ? String(m) : ""} aria-label={`${label} month`} className={box}>
          <option value="">Month</option>
          {MONTHS.map((mon, i) => (
            <option key={mon} value={i + 1}>
              {mon}
            </option>
          ))}
        </select>
        <select name={`${name}_year`} defaultValue={y ? String(y) : ""} aria-label={`${label} year`} className={box}>
          <option value="">Year</option>
          {years.map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
        </select>
      </div>
    </fieldset>
  );
}
