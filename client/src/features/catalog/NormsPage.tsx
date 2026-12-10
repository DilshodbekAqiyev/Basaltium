import { Loader2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { DecimalInput } from '@/components/common/DecimalInput';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState, TableSkeleton } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useCatalog } from '@/hooks/useReference';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { parseDecimal, toInputString } from '@/lib/format';
import { RAW_SECTION_LABELS } from '@/lib/labels';
import type { RawMaterialDto, RawSection } from '@/lib/types';
import { useUpdateNorms } from './api';

const SECTIONS: RawSection[] = ['stone', 'chemical', 'utility'];

type Drafts = Record<string, string>;

const UNIT_SUGGESTIONS = ['кг', 'т', 'кв/ч', 'м3', 'л'];

function sameNorm(draft: string, norm: number | null): boolean {
  return parseDecimal(draft) === norm;
}

interface SectionProps {
  section: RawSection;
  items: RawMaterialDto[];
  drafts: Drafts;
  unitDrafts: Drafts;
  onChange: (id: string, value: string) => void;
  onUnitChange: (id: string, value: string) => void;
}

function NormsSection({ section, items, drafts, unitDrafts, onChange, onUnitChange }: SectionProps) {
  const t = useT();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{RAW_SECTION_LABELS[section]}</CardTitle>
        {section === 'stone' && (
          <CardDescription>{t('cat.norm.stoneNote')}</CardDescription>
        )}
      </CardHeader>
      <CardContent className="px-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">{t('cat.norm.colRaw')}</TableHead>
              <TableHead className="w-28">{t('cat.colUnit')}</TableHead>
              <TableHead className="w-44 pr-4 text-right">{t('cat.norm.colNorm')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item, index) => {
              const draft = drafts[item.id] ?? '';
              const unitDraft = unitDrafts[item.id] ?? item.unit;
              const changed = !sameNorm(draft, item.norm) || unitDraft.trim() !== item.unit;
              const ignored = section === 'stone' && index > 0;
              return (
                <TableRow key={item.id} className={changed ? 'bg-warning/10' : undefined}>
                  <TableCell className="max-w-[18rem] pl-4 whitespace-normal">
                    <div className="text-sm">{item.name}</div>
                    <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                      {t('cat.norm.perTon', { unit: unitDraft })}
                      {item.normDisplay !== 'number' && <Badge variant="outline">{t('cat.norm.hiddenInReport')}</Badge>}
                      {ignored && <Badge variant="outline">{t('cat.norm.ignored')}</Badge>}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Input
                      className="h-10"
                      list="norm-units"
                      aria-label={t('cat.norm.unitAria', { name: item.name })}
                      value={unitDraft}
                      maxLength={20}
                      onChange={(e) => onUnitChange(item.id, e.target.value)}
                    />
                  </TableCell>
                  <TableCell className="pr-4">
                    <DecimalInput
                      className="h-10"
                      aria-label={t('cat.norm.normAria', { name: item.name })}
                      value={draft}
                      onValueChange={(value) => onChange(item.id, value)}
                    />
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

export default function NormsPage() {
  const t = useT();
  const { data, isLoading, error, refetch } = useCatalog();
  const [edits, setEdits] = useState<Drafts>({});
  const [unitEdits, setUnitEdits] = useState<Drafts>({});
  const update = useUpdateNorms();
  const raws = useMemo(() => (data?.raws ?? []).filter((r) => r.active), [data]);

  const drafts: Drafts = useMemo(() => Object.fromEntries(raws.map((r) => [r.id, edits[r.id] ?? toInputString(r.norm)])), [raws, edits]);
  const unitOf = (r: RawMaterialDto): string => (unitEdits[r.id] ?? r.unit).trim();
  const changes = raws.filter((r) => !sameNorm(drafts[r.id], r.norm) || unitOf(r) !== r.unit);
  const hasEmptyUnit = changes.some((r) => unitOf(r) === '');

  const handleSave = () => {
    update.mutate(
      changes.map((r) => ({ id: r.id, norm: parseDecimal(drafts[r.id]), unit: unitOf(r) })),
      {
        onSuccess: () => {
          setEdits({});
          setUnitEdits({});
          toast.success(t('cat.norm.saved', { count: changes.length }));
        },
        onError: (err: unknown) => toast.error(errorMessage(err)),
      },
    );
  };

  return (
    <div>
      <PageHeader
        title={t('cat.norm.title')}
        description={t('cat.norm.description')}
        actions={
          <Button size="lg" onClick={handleSave} disabled={changes.length === 0 || hasEmptyUnit || update.isPending}>
            {update.isPending && <Loader2 className="animate-spin" />}
            {t('save.save')}{changes.length > 0 ? ` (${changes.length})` : ''}
          </Button>
        }
      />
      {isLoading && <TableSkeleton rows={10} cols={2} />}
      {error && <ErrorState error={error} onRetry={() => void refetch()} />}
      {data && (
        <form className="grid gap-4" onSubmit={(e) => e.preventDefault()}>
          <datalist id="norm-units">
            {UNIT_SUGGESTIONS.map((u) => (
              <option key={u} value={u} />
            ))}
          </datalist>
          {SECTIONS.map((section) => {
            const items = raws.filter((r) => r.section === section);
            if (items.length === 0) return null;
            return (
              <NormsSection
                key={section}
                section={section}
                items={items}
                drafts={drafts}
                unitDrafts={unitEdits}
                onChange={(id, value) => setEdits((prev) => ({ ...prev, [id]: value }))}
                onUnitChange={(id, value) => setUnitEdits((prev) => ({ ...prev, [id]: value }))}
              />
            );
          })}
        </form>
      )}
    </div>
  );
}
