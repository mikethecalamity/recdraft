"use client";

export type ChipOption = { value: number; label: string; disabled?: boolean; title?: string };

/** A row of tappable chips for a short list (e.g. rounds). Tap the chosen chip again to clear it. */
export function ChipGroup({
  label,
  options,
  value,
  onChange,
  disabled,
  className = "",
}: {
  label: string;
  options: ChipOption[];
  value: number | null;
  onChange: (value: number | null) => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={`flex flex-wrap gap-1.5 ${className}`}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            title={o.title}
            disabled={disabled || (o.disabled && !on)}
            onClick={() => onChange(on ? null : o.value)}
            className={`min-w-9 rounded-full border px-2.5 py-1.5 text-sm font-medium transition-colors disabled:cursor-not-allowed ${
              on
                ? "border-emerald-600 bg-emerald-600 text-white disabled:opacity-70"
                : o.disabled
                  ? "border-neutral-200 text-neutral-400 line-through dark:border-neutral-800 dark:text-neutral-600"
                  : "border-neutral-300 text-neutral-700 hover:border-emerald-500 hover:bg-emerald-50 disabled:opacity-50 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-emerald-950/40"
            }`}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
