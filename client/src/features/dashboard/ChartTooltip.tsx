import { formatNumber } from '@/lib/format';

export interface TooltipEntry {
  name?: string | number;
  value?: number | string | readonly (number | string)[];
  color?: string;
  dataKey?: string | number;
}

type Props = {
  active?: boolean;
  label?: string | number;
  payload?: readonly TooltipEntry[];
  unit?: string;
  decimals?: number;
  labelFormatter?: (label: string | number) => string;
};

/** Theme-aware tooltip for recharts. */
export function ChartTooltip({ active, label, payload, unit = '', decimals = 2, labelFormatter }: Props) {
  if (!active || !payload?.length) return null;
  return (
    <div className="min-w-36 rounded-lg border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      {label !== undefined && (
        <div className="mb-1.5 font-medium">{labelFormatter ? labelFormatter(label) : String(label)}</div>
      )}
      <ul className="space-y-1">
        {payload.map((entry) => (
          <li key={String(entry.dataKey ?? entry.name)} className="flex items-center gap-2">
            <span className="size-2 rounded-sm" style={{ background: entry.color }} aria-hidden />
            <span className="text-muted-foreground">{entry.name}</span>
            <span className="num ml-auto font-medium">
              {typeof entry.value === 'number' ? formatNumber(entry.value, decimals) : String(entry.value ?? '')} {unit}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
