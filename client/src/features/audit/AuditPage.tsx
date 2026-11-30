import { Loader2, ScrollText } from 'lucide-react';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/common/States';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatDateTime } from '@/lib/dates';
import { useAudit } from './api';

function detailsText(details: unknown): string {
  if (details === null || details === undefined) return '';
  if (typeof details === 'string') return details;
  try {
    return JSON.stringify(details);
  } catch {
    return String(details);
  }
}

export default function AuditPage() {
  const { data, isLoading, error, refetch, fetchNextPage, hasNextPage, isFetchingNextPage } = useAudit();
  const entries = data?.pages.flat() ?? [];

  return (
    <div>
      <PageHeader title="Audit" description="Tizimdagi so'nggi o'zgarishlar jurnali" />
      {isLoading && <TableSkeleton rows={10} cols={4} />}
      {error && <ErrorState error={error} onRetry={() => void refetch()} />}
      {data && entries.length === 0 && <EmptyState icon={ScrollText} title="Jurnal bo'sh" />}
      {entries.length > 0 && (
        <Card className="py-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-4">Vaqt</TableHead>
                <TableHead>Foydalanuvchi</TableHead>
                <TableHead>Amal</TableHead>
                <TableHead>Obyekt</TableHead>
                <TableHead className="pr-4">Tafsilotlar</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map((e) => {
                const details = detailsText(e.details);
                return (
                  <TableRow key={e.id}>
                    <TableCell className="num pl-4 text-xs whitespace-nowrap">{formatDateTime(e.createdAt)}</TableCell>
                    <TableCell className="font-medium">{e.username}</TableCell>
                    <TableCell>
                      <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{e.action}</code>
                    </TableCell>
                    <TableCell className="text-sm">{e.entity}</TableCell>
                    <TableCell className="max-w-md pr-4">
                      <span className="line-clamp-2 font-mono text-xs break-all text-muted-foreground" title={details}>
                        {details}
                      </span>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </Card>
      )}
      {hasNextPage && (
        <div className="mt-4 flex justify-center">
          <Button variant="outline" onClick={() => void fetchNextPage()} disabled={isFetchingNextPage}>
            {isFetchingNextPage && <Loader2 className="animate-spin" />}
            Yana yuklash
          </Button>
        </div>
      )}
    </div>
  );
}
