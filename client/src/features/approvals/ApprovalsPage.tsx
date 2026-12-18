import { Check, ClipboardCheck, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { BrigadeChip } from '@/components/common/BrigadeChip';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState, ErrorState, TableSkeleton } from '@/components/common/States';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth, userCan } from '@/features/auth/useAuth';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { formatDateTime } from '@/lib/dates';
import { SHIFT_LABELS } from '@/lib/labels';
import { useApprovals, useDecideApproval, type ApprovalDto, type ApprovalStatus } from './api';

const FILTERS: (ApprovalStatus | 'all')[] = ['pending', 'approved', 'rejected', 'all'];

function StatusBadge({ status }: { status: ApprovalStatus }) {
  const t = useT();
  if (status === 'approved') return <Badge>{t('apr.approved')}</Badge>;
  if (status === 'rejected') return <Badge variant="destructive">{t('apr.rejected')}</Badge>;
  return <Badge variant="secondary">{t('apr.pending')}</Badge>;
}

function ApprovalCard({ item, canDecide, onApprove, onReject, busy }: { item: ApprovalDto; canDecide: boolean; onApprove: () => void; onReject: () => void; busy: boolean }) {
  const t = useT();
  return (
    <Card>
      <CardContent className="grid gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="num font-medium">{item.date.split('-').reverse().join('.')}</span>
            <span className="text-sm text-muted-foreground">{SHIFT_LABELS[item.shift]}</span>
            <BrigadeChip brigade={item.brigade} />
            {item.brigadiers.length > 0 && <span className="text-sm text-muted-foreground">{item.brigadiers.join(', ')}</span>}
          </div>
          <StatusBadge status={item.status} />
        </div>
        <ul className="grid gap-1 text-sm">
          {item.lines.map((line) => (
            <li key={line.product} className="flex justify-between gap-4">
              <span>{line.name}</span>
              <span className="num whitespace-nowrap">{t('apr.packs', { n: line.packs })}</span>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
          <span className="num text-sm font-medium">
            {t('apr.packs', { n: item.packs })} · {t('apr.tons', { n: item.tons.toFixed(1) })}
          </span>
          {item.status === 'pending' && canDecide && (
            <div className="flex gap-2">
              <Button variant="outline" size="sm" disabled={busy} onClick={onReject}>
                <X aria-hidden /> {t('apr.reject')}
              </Button>
              <Button size="sm" disabled={busy} onClick={onApprove}>
                <Check aria-hidden /> {t('apr.approve')}
              </Button>
            </div>
          )}
          {item.status !== 'pending' && item.decidedAt && (
            <span className="text-xs text-muted-foreground">{t('apr.decidedBy', { name: item.decidedByName, time: formatDateTime(item.decidedAt) })}</span>
          )}
        </div>
        {item.note && <p className="text-xs text-muted-foreground">{item.note}</p>}
      </CardContent>
    </Card>
  );
}

export default function ApprovalsPage() {
  const t = useT();
  const { user } = useAuth();
  const canDecide = userCan(user, 'shiftApproval', 'update');
  const [filter, setFilter] = useState<ApprovalStatus | 'all'>('pending');
  const { data, isLoading, error, refetch } = useApprovals(filter);
  const decide = useDecideApproval();
  const [rejecting, setRejecting] = useState<ApprovalDto | null>(null);
  const [note, setNote] = useState('');

  const send = (item: ApprovalDto, decision: 'approved' | 'rejected', reason?: string) =>
    decide.mutate(
      { id: item.id, decision, digest: item.digest, note: reason },
      {
        onSuccess: () => {
          toast.success(t(decision === 'approved' ? 'apr.approvedDone' : 'apr.rejectedDone'));
          setRejecting(null);
          setNote('');
        },
        // The figures changed under the page, or someone decided first: show the latest.
        onError: (e) => {
          toast.error(errorMessage(e));
          void refetch();
        },
      },
    );

  return (
    <div>
      <PageHeader title={t('apr.title')} description={t('apr.description')} />
      {data && !data.enabled && (
        <Alert className="mb-4">
          <AlertDescription>{t('apr.off')}</AlertDescription>
        </Alert>
      )}
      <Tabs value={filter} onValueChange={(value) => setFilter(value as ApprovalStatus | 'all')} className="mb-4">
        <TabsList>
          {FILTERS.map((f) => (
            <TabsTrigger key={f} value={f}>
              {t(`apr.${f}` as const)}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      {isLoading && <TableSkeleton rows={4} cols={3} />}
      {error && <ErrorState error={error} onRetry={() => void refetch()} />}
      {data && data.items.length === 0 && <EmptyState icon={ClipboardCheck} title={t('apr.empty')} />}
      <div className="grid gap-3 md:grid-cols-2">
        {data?.items.map((item) => (
          <ApprovalCard
            key={item.id}
            item={item}
            canDecide={canDecide}
            busy={decide.isPending}
            onApprove={() => send(item, 'approved')}
            onReject={() => setRejecting(item)}
          />
        ))}
      </div>
      <AlertDialog open={rejecting !== null} onOpenChange={(open) => !open && setRejecting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('apr.rejectTitle')}</AlertDialogTitle>
            <AlertDialogDescription>{t('apr.rejectText')}</AlertDialogDescription>
          </AlertDialogHeader>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder={t('apr.noteLabel')} />
          <AlertDialogFooter>
            <AlertDialogCancel>{t('apr.cancel')}</AlertDialogCancel>
            <Button variant="destructive" disabled={decide.isPending} onClick={() => rejecting && send(rejecting, 'rejected', note.trim())}>
              {t('apr.reject')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
