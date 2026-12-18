import { useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState, PageSkeleton } from '@/components/common/States';
import { UnsavedChangesDialog } from '@/components/common/UnsavedChangesDialog';
import { SaveBar } from '@/features/shift-entry/SaveBar';
import { useSettings } from '@/hooks/useReference';
import { useUnsavedChanges } from '@/hooks/useUnsavedChanges';
import { useT } from '@/i18n/store';
import { ApiError, errorMessage } from '@/lib/api';
import type { ReportTexts, SettingsDto } from '@/lib/types';
import { useSaveSettings } from './api';
import { AlertsCard } from './AlertsCard';
import { BrigadesCard } from './BrigadesCard';
import { FeaturesCard } from './FeaturesCard';
import { TextsCard } from './TextsCard';
import { WarehouseCard } from './WarehouseCard';

/** Signature lines left empty are dropped. */
function cleanTexts<T extends Partial<ReportTexts>>(t: T): T {
  const out: Record<string, unknown> = { ...t };
  for (const [k, v] of Object.entries(out)) if (Array.isArray(v)) out[k] = v.filter((l) => String(l).trim() !== '');
  return out as T;
}

function normalize(s: SettingsDto): SettingsDto {
  return {
    ...s,
    brigades: s.brigades.map((b) => ({ ...b, name: b.name.trim(), brigadierName: b.brigadierName.trim(), code: b.code.trim(), texts: b.texts && cleanTexts(b.texts) })),
    texts: {
      ...s.texts,
      rawSignatures: s.texts.rawSignatures.filter((l) => l.trim() !== ''),
      productSignatures: s.texts.productSignatures.filter((l) => l.trim() !== ''),
      productSignaturesRight: s.texts.productSignaturesRight.filter((l) => l.trim() !== ''),
      shiftHandoverSignatures: s.texts.shiftHandoverSignatures.filter((l) => l.trim() !== ''),
      shiftChiefSignatures: s.texts.shiftChiefSignatures.filter((l) => l.trim() !== ''),
      receiptSignatures: s.texts.receiptSignatures.filter((l) => l.trim() !== ''),
      attendanceSignatures: s.texts.attendanceSignatures.filter((l) => l.trim() !== ''),
      attendanceApproval: s.texts.attendanceApproval.filter((l) => l.trim() !== ''),
    },
  };
}

function SettingsForm({ initial, refetch }: { initial: SettingsDto; refetch: () => Promise<unknown> }) {
  const t = useT();
  const [form, setForm] = useState<SettingsDto>(initial);
  const save = useSaveSettings();
  const isDirty = JSON.stringify(form) !== JSON.stringify(initial);
  const blocker = useUnsavedChanges(isDirty && !save.isPending);
  const missingCode = form.brigades.some((b) => b.code.trim() === '');

  const handleSave = () => {
    if (missingCode) {
      toast.error(t('set.errCode'));
      return;
    }
    save.mutate(normalize(form), {
      onSuccess: () => toast.success(t('set.saved')),
      onError: (error) => {
        toast.error(errorMessage(error));
        // Another admin saved meanwhile: reload so the form shows (and is keyed to) the latest revision.
        if (error instanceof ApiError && error.status === 409) void refetch();
      },
    });
  };

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
      <FeaturesCard />
      <AlertsCard />
      <BrigadesCard brigades={form.brigades} onChange={(brigades) => setForm((prev) => ({ ...prev, brigades }))} />
      <WarehouseCard value={form.warehouse} onChange={(warehouse) => setForm((prev) => ({ ...prev, warehouse }))} />
      <TextsCard
        value={form.texts}
        onChange={(texts) => setForm((prev) => ({ ...prev, texts }))}
        brigades={form.brigades}
        onBrigadesChange={(brigades) => setForm((prev) => ({ ...prev, brigades }))}
      />
      <SaveBar
        isDirty={isDirty}
        isSaving={save.isPending}
        onSave={handleSave}
        onReset={() => setForm(initial)}
        summary={t('set.summary', { codes: `${form.warehouse.rawCode || '—'} · ${form.brigades.filter((b) => !b.test).map((b) => b.code || '?').join(' · ')}` })}
      />
      <UnsavedChangesDialog blocker={blocker} />
    </div>
  );
}

export default function SettingsPage() {
  const t = useT();
  const { data, isLoading, error, refetch } = useSettings();
  return (
    <div>
      <PageHeader title={t('set.title')} description={t('set.description')} />
      {isLoading && <PageSkeleton />}
      {error && <ErrorState error={error} onRetry={() => void refetch()} />}
      {data && <SettingsForm key={JSON.stringify(data)} initial={data} refetch={refetch} />}
    </div>
  );
}
