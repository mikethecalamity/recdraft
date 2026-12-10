const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const box = "rounded-lg border border-neutral-300 bg-white px-3 py-2 text-base dark:border-neutral-700 dark:bg-neutral-900";

/** Month + year picker (Safari has no <input type="month">). Submits <name>_month and <name>_year. */
export function MonthYear({ name, label, value }: { name: string; label: string; value?: string | null }) {
  const [y, m] = value ? value.split("-").map(Number) : [undefined, undefined];
  return (
    <fieldset className="space-y-1">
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
        <input
          name={`${name}_year`}
          inputMode="numeric"
          placeholder="Year"
          defaultValue={y ?? ""}
          aria-label={`${label} year`}
          className={`${box} w-24`}
        />
      </div>
    </fieldset>
  );
}
