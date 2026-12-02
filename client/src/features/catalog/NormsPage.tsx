import { Loader2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { DecimalInput } from '@/components/common/DecimalInput';
import { PageHeader } from '@/components/common/PageHeader';
import { ErrorState, TableSkeleton } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useCatalog } from '@/hooks/useReference';
import { errorMessage } from '@/lib/api';
import { parseDecimal, toInputString } from '@/lib/format';
import { RAW_SECTION_LABELS } from '@/lib/labels';
import type { RawMaterialDto, RawSection } from '@/lib/types';
import { useUpdateNorms } from './api';

const SECTIONS: RawSection[] = ['stone', 'chemical', 'utility'];

type Drafts = Record<string, string>;

function sameNorm(draft: string, norm: number | null): boolean {
  return parseDecimal(draft) === norm;
}

function NormsSection({ section, items, drafts, onChange }: { section: RawSection; items: RawMaterialDto[]; drafts: Drafts; onChange: (id: string, value: string) => void }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{RAW_SECTION_LABELS[section]}</CardTitle>
        {section === 'stone' && (
          <CardDescription>Tosh bo'limida me'yor umumiy: hisobotda faqat birinchi qatordagi me'yor ishlatiladi.</CardDescription>
        )}
      </CardHeader>
      <CardContent className="px-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Xom ashyo</TableHead>
              <TableHead className="w-44 pr-4 text-right">Me'yor (1 tonnaga)</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {items.map((item, index) => {
              const draft = drafts[item.id] ?? '';
              const changed = !sameNorm(draft, item.norm);
              const ignored = section === 'stone' && index > 0;
              return (
                <TableRow key={item.id} className={changed ? 'bg-warning/10' : undefined}>
                  <TableCell className="max-w-[18rem] pl-4 whitespace-normal">
                    <div className="text-sm">{item.name}</div>
                    <div className="flex flex-wrap items-center gap-1 text-xs text-muted-foreground">
                      {item.unit}/tn
                      {item.normDisplay !== 'number' && <Badge variant="outline">Hisobotda yashirin</Badge>}
                      {ignored && <Badge variant="outline">Hisobga olinmaydi</Badge>}
                    </div>
                  </TableCell>
                  <TableCell className="pr-4">
                    <DecimalInput
                      className="h-10"
                      aria-label={`${item.name}: me'yor`}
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
  const { data, isLoading, error, refetch } = useCatalog();
  const [edits, setEdits] = useState<Drafts>({});
  const update = useUpdateNorms();
  const raws = useMemo(() => (data?.raws ?? []).filter((r) => r.active), [data]);

  const drafts: Drafts = useMemo(() => Object.fromEntries(raws.map((r) => [r.id, edits[r.id] ?? toInputString(r.norm)])), [raws, edits]);
  const changes = raws.filter((r) => !sameNorm(drafts[r.id], r.norm));

  const handleSave = () => {
    update.mutate(
      changes.map((r) => ({ id: r.id, norm: parseDecimal(drafts[r.id]) })),
      {
        onSuccess: () => {
          setEdits({});
          toast.success(`${changes.length} ta me'yor saqlandi`);
        },
        onError: (err: unknown) => toast.error(errorMessage(err)),
      },
    );
  };

  return (
    <div>
      <PageHeader
        title="Me'yorlar"
        description="Har bir xom ashyoning 1 tonna mahsulotga sarf me'yori. Hammasini bir joyda o'zgartirib, bir marta saqlang."
        actions={
          <Button size="lg" onClick={handleSave} disabled={changes.length === 0 || update.isPending}>
            {update.isPending && <Loader2 className="animate-spin" />}
            Saqlash{changes.length > 0 ? ` (${changes.length})` : ''}
          </Button>
        }
      />
      {isLoading && <TableSkeleton rows={10} cols={2} />}
      {error && <ErrorState error={error} onRetry={() => void refetch()} />}
      {data && (
        <form className="grid gap-4" onSubmit={(e) => e.preventDefault()}>
          {SECTIONS.map((section) => {
            const items = raws.filter((r) => r.section === section);
            if (items.length === 0) return null;
            return (
              <NormsSection
                key={section}
                section={section}
                items={items}
                drafts={drafts}
                onChange={(id, value) => setEdits((prev) => ({ ...prev, [id]: value }))}
              />
            );
          })}
        </form>
      )}
    </div>
  );
}
