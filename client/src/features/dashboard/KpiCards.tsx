import type { LucideIcon } from 'lucide-react';
import { Box, Clock, Moon, Package, Sun, Weight } from 'lucide-react';
import type { ReactNode } from 'react';
import { BrigadeChip } from '@/components/common/BrigadeChip';
import { Card } from '@/components/ui/card';
import { useNow } from '@/hooks/useNow';
import { useT } from '@/i18n/store';
import { formatDateLong, formatTime } from '@/lib/dates';
import { formatNumber, formatPacks, formatTons } from '@/lib/format';
import { SHIFT_LABELS } from '@/lib/labels';
import type { DashboardDto } from '@/lib/types';

type KpiProps = {
  label: string;
  value: string;
  unit: string;
  icon: LucideIcon;
  hint?: ReactNode;
};

function Kpi({ label, value, unit, icon: Icon, hint }: KpiProps) {
  return (
    <Card className="relative gap-2 px-4 py-4">
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>{label}</span>
        <span className="flex size-8 items-center justify-center rounded-lg bg-primary/12 text-primary">
          <Icon className="size-4" aria-hidden />
        </span>
      </div>
      <div className="flex items-baseline gap-1.5">
        <span className="num font-heading text-xl font-semibold tracking-tight sm:text-3xl">{value}</span>
        <span className="text-sm text-muted-foreground">{unit}</span>
      </div>
      {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
    </Card>
  );
}

function CurrentShiftCard({ current }: { current: DashboardDto['current'] }) {
  const t = useT();
  const now = useNow(1000);
  const Icon = current.shift === 'day' ? Sun : Moon;
  return (
    <Card className="relative col-span-2 gap-2 overflow-hidden bg-sidebar px-4 py-4 sm:col-span-1 text-sidebar-foreground ring-sidebar-border">
      <div className="flex items-center justify-between text-sm text-sidebar-foreground/70">
        <span className="flex items-center gap-1.5">
          <Clock className="size-3.5" aria-hidden /> {t('kpi.currentShift')}
        </span>
        <span className="flex size-8 items-center justify-center rounded-lg bg-sidebar-primary/20 text-sidebar-primary">
          <Icon className="size-4" aria-hidden />
        </span>
      </div>
      <div className="num font-heading text-2xl font-semibold tracking-tight sm:text-3xl" aria-live="off">
        {formatTime(now)}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-sidebar-foreground/70">
        <span>{SHIFT_LABELS[current.shift]}</span>
        <BrigadeChip brigade={current.brigade} />
      </div>
      <div className="text-[11px] text-sidebar-foreground/50">{formatDateLong(current.date)}</div>
    </Card>
  );
}

export function KpiCards({ data }: { data: DashboardDto }) {
  const t = useT();
  const shifts = data.brigades.reduce((acc, b) => acc + b.shifts, 0);
  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      <Kpi
        label={t('kpi.produced')}
        value={formatTons(data.producedTons)}
        unit={t('unit.tn')}
        icon={Weight}
        hint={
          data.extraBrigades?.length
            ? t('kpi.shiftsWithExtras', { count: shifts, tons: formatTons(data.producedTonsWithExtras) })
            : t('kpi.shifts', { count: shifts })
        }
      />
      <Kpi label={t('kpi.volume')} value={formatNumber(data.producedM3, 2)} unit={t('unit.m3')} icon={Box} />
      <Kpi label={t('kpi.packs')} value={formatPacks(data.producedPacks)} unit={t('unit.pack')} icon={Package} />
      <CurrentShiftCard current={data.current} />
    </div>
  );
}
