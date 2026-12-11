import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText, Badge, Button, Card, DayBar, EmptyState, ErrorState, Field, Loading, MonthBar, Row, Screen, SearchBox, Segmented, SectionTitle, Select, Sheet, Toggle } from '@/components/ui';
import { useAuth } from '@/features/auth/useAuth';
import { useCreateSpareItem, useCreateSpareMove, useDeleteSpareMove, useSpares, useUpdateSpareItem, useUpdateSpareMove } from '@/features/spares/api';
import { useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { currentYearMonth, formatDateShort, todayYmd } from '@/lib/dates';
import { formatNumber, isValidDecimalInput, parseDecimal, toInputString } from '@/lib/format';
import { includesText, toNeedle } from '@/lib/search';
import { usePalette } from '@/lib/theme';
import { toast } from '@/lib/toast';
import type { SpareItemDto, SpareMoveDto, SpareMoveKind } from '@/lib/types';

const qty = (value: number): string => formatNumber(value, 3);
const ALL = 'all';
type KindFilter = typeof ALL | SpareMoveKind;

/** Internal warehouse: spare parts with the month's receipts (kirim) and issues (chiqim) of each. */
export default function SparesScreen() {
  const t = useT();
  const palette = usePalette();
  const { canEditSpares } = useAuth();
  const [ym, setYm] = useState(currentYearMonth);
  const [itemSheet, setItemSheet] = useState<{ item: SpareItemDto | null } | null>(null);
  const [moveSheet, setMoveSheet] = useState<{ move: SpareMoveDto | null; kind: SpareMoveKind } | null>(null);
  const [search, setSearch] = useState('');
  const [itemFilter, setItemFilter] = useState(ALL);
  const [kindFilter, setKindFilter] = useState<KindFilter>(ALL);
  const spares = useSpares(ym.year, ym.month);
  const remove = useDeleteSpareMove();
  const data = spares.data;
  const needle = toNeedle(search);
  // A filter naming an item that is gone from the month's list would hide everything: treat it as "all".
  const activeItem = data?.items.some((i) => i.id === itemFilter) ? itemFilter : ALL;
  const shownItems = (data?.items ?? []).filter((i) => (activeItem === ALL || i.id === activeItem) && (needle === '' || includesText(i.name, needle)));
  const shownMoves = (data?.moves ?? []).filter(
    (m) => (activeItem === ALL || m.item === activeItem) && (kindFilter === ALL || m.kind === kindFilter) && (needle === '' || includesText(`${m.itemName} ${m.party} ${m.note}`, needle)),
  );

  const askDelete = (m: SpareMoveDto) =>
    confirmAction({
      title: t('spare.deleteTitle'),
      message: t(m.kind === 'in' ? 'spare.deleteDescriptionIn' : 'spare.deleteDescriptionOut', { item: m.itemName, qty: qty(m.qty), unit: m.unit }),
      confirmLabel: t('act.delete'),
      onConfirm: () => remove.mutate(m.id, { onSuccess: () => toast.success(t('spare.deleted')), onError: (e) => toast.error(errorMessage(e)) }),
    });

  return (
    <Screen onRefresh={() => spares.refetch()}>
      <Stack.Screen options={{ title: t('spare.title') }} />
      <MonthBar value={ym} onChange={setYm} />
      {canEditSpares ? (
        <View style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            <Button icon="arrow-down-outline" label={t('spare.in')} onPress={() => setMoveSheet({ move: null, kind: 'in' })} disabled={!data || data.items.length === 0} style={{ flex: 1 }} />
            <Button kind="secondary" icon="arrow-up-outline" label={t('spare.out')} onPress={() => setMoveSheet({ move: null, kind: 'out' })} disabled={!data || data.items.length === 0} style={{ flex: 1 }} />
          </View>
          <Button kind="secondary" icon="add" label={t('spare.newItem')} onPress={() => setItemSheet({ item: null })} block />
        </View>
      ) : null}
      {data && data.items.length > 0 ? (
        <View style={{ gap: 12 }}>
          <SearchBox value={search} onChangeText={setSearch} placeholder={t('spare.search')} />
          <Select value={activeItem} options={[{ value: ALL, label: t('spare.allItems') }, ...data.items.map((i) => ({ value: i.id, label: `${i.name} (${i.unit})` }))]} onChange={setItemFilter} label={t('spare.filterItem')} />
          <Segmented
            value={kindFilter}
            options={[
              { value: ALL, label: t('spare.kindAll') },
              { value: 'in', label: t('spare.kindIn') },
              { value: 'out', label: t('spare.kindOut') },
            ]}
            onChange={setKindFilter}
          />
        </View>
      ) : null}

      {spares.isPending ? <Loading /> : null}
      {spares.isError && !data ? <ErrorState error={spares.error} onRetry={() => void spares.refetch()} /> : null}
      {data && data.items.length === 0 ? <EmptyState icon="construct-outline" title={t('spare.emptyItems')} hint={canEditSpares ? t('spare.emptyItemsHint') : undefined} /> : null}
      {data && data.items.length > 0 && shownItems.length === 0 ? <EmptyState icon="search-outline" title={t('spare.noItemMatch')} /> : null}

      {shownItems.map((i) => (
        <Card key={i.id} style={[{ gap: 2 }, !i.active && { opacity: 0.6 }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <AppText style={{ fontWeight: '600', flex: 1 }}>{i.name}</AppText>
            {!i.active ? <Badge label={t('spare.hidden')} /> : null}
            {canEditSpares ? (
              <Pressable accessibilityRole="button" accessibilityLabel={t('spare.editItem', { name: i.name })} hitSlop={10} onPress={() => setItemSheet({ item: i })}>
                <Ionicons name="create-outline" size={22} color={palette.text} />
              </Pressable>
            ) : null}
          </View>
          <Row label={t('spare.col.opening')} value={`${qty(i.opening)} ${i.unit}`} />
          <Row label={t('spare.in')} value={qty(i.in)} />
          <Row label={t('spare.out')} value={qty(i.out)} />
          <Row label={t('spare.col.closing')} value={`${qty(i.closing)} ${i.unit}`} tone="primary" />
          <Row label={t('spare.col.balance')} value={`${qty(i.balance)} ${i.unit}`} last />
        </Card>
      ))}

      {data && data.items.length > 0 ? <SectionTitle>{t('spare.moves')}</SectionTitle> : null}
      {data && data.moves.length === 0 && data.items.length > 0 ? <EmptyState icon="swap-vertical-outline" title={t('spare.noMoves')} /> : null}
      {data && data.moves.length > 0 && shownMoves.length === 0 ? <EmptyState icon="search-outline" title={t('spare.noMoveMatch')} /> : null}
      {shownMoves.map((m) => (
        <Card key={m.id} style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Badge tone={m.kind === 'in' ? 'success' : 'warning'} label={m.kind === 'in' ? t('spare.in') : t('spare.out')} />
            <AppText style={{ fontWeight: '600', flex: 1 }}>{m.itemName}</AppText>
            <AppText variant="number">
              {qty(m.qty)} {m.unit}
            </AppText>
          </View>
          <AppText variant="caption" tone="muted">
            {formatDateShort(m.date)}
            {m.party ? ` · ${m.party}` : ''}
            {m.note ? ` · ${m.note}` : ''}
          </AppText>
          {canEditSpares ? (
            <View style={{ flexDirection: 'row', gap: 16, paddingTop: 4 }}>
              <Pressable accessibilityRole="button" accessibilityLabel={t('act.edit')} hitSlop={10} onPress={() => setMoveSheet({ move: m, kind: m.kind })}>
                <Ionicons name="create-outline" size={22} color={palette.text} />
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={t('act.delete')} hitSlop={10} onPress={() => askDelete(m)}>
                <Ionicons name="trash-outline" size={22} color={palette.danger} />
              </Pressable>
            </View>
          ) : null}
        </Card>
      ))}

      {itemSheet ? <ItemSheet item={itemSheet.item} onClose={() => setItemSheet(null)} /> : null}
      {moveSheet && data ? <MoveSheet items={data.items} move={moveSheet.move} kind={moveSheet.kind} onClose={() => setMoveSheet(null)} /> : null}
    </Screen>
  );
}

function ItemSheet({ item, onClose }: { item: SpareItemDto | null; onClose: () => void }) {
  const t = useT();
  const [name, setName] = useState(item?.name ?? '');
  const [unit, setUnit] = useState(item?.unit ?? '');
  const [active, setActive] = useState(item?.active ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const create = useCreateSpareItem();
  const update = useUpdateSpareItem();

  const submit = () => {
    const next: Record<string, string> = {};
    if (!name.trim()) next.name = t('spare.item.errName');
    if (!unit.trim()) next.unit = t('spare.item.errUnit');
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    const input = { name: name.trim(), unit: unit.trim(), active };
    const options = {
      onSuccess: () => {
        toast.success(item ? t('spare.item.saved') : t('spare.item.added', { name: input.name }));
        onClose();
      },
      onError: (e: unknown) => toast.error(errorMessage(e)),
    };
    if (item) update.mutate({ id: item.id, input }, options);
    else create.mutate(input, options);
  };

  return (
    <Sheet
      visible
      title={item ? t('spare.item.edit') : t('spare.item.new')}
      onClose={onClose}
      footer={
        <>
          <Button kind="secondary" label={t('common.cancel')} onPress={onClose} style={{ flex: 1 }} />
          <Button label={t('save.save')} icon="checkmark" onPress={submit} loading={create.isPending || update.isPending} style={{ flex: 1 }} />
        </>
      }
    >
      <AppText tone="muted">{t('spare.item.description')}</AppText>
      <Field label={t('spare.item.name')} value={name} onChangeText={setName} error={errors.name} />
      <Field label={t('spare.item.unit')} value={unit} onChangeText={setUnit} error={errors.unit} />
      {item ? <Toggle label={t('spare.item.active')} value={active} onChange={setActive} /> : null}
    </Sheet>
  );
}

function MoveSheet({ items, move, kind, onClose }: { items: SpareItemDto[]; move: SpareMoveDto | null; kind: SpareMoveKind; onClose: () => void }) {
  const t = useT();
  const isIn = kind === 'in';
  const [itemId, setItemId] = useState(move?.item ?? '');
  const [date, setDate] = useState(move?.date ?? todayYmd());
  const [amount, setAmount] = useState(toInputString(move?.qty));
  const [party, setParty] = useState(move?.party ?? '');
  const [note, setNote] = useState(move?.note ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const create = useCreateSpareMove();
  const update = useUpdateSpareMove();
  const item = items.find((i) => i.id === itemId);
  // New movements go to active items; the edited movement's own item stays listed even if hidden since.
  const selectable = items.filter((i) => i.active || i.id === move?.item);

  const submit = () => {
    const parsed = parseDecimal(amount);
    const next: Record<string, string> = {};
    if (!itemId) next.item = t('spare.mv.errItem');
    if (parsed === null || parsed <= 0) next.qty = t('spare.mv.errQty');
    setErrors(next);
    if (Object.keys(next).length > 0 || parsed === null) return;
    const input = { item: itemId, date, kind, qty: parsed, party: party.trim(), note: note.trim() };
    const options = {
      onSuccess: () => {
        toast.success(t('spare.mv.saved'));
        onClose();
      },
      onError: (e: unknown) => toast.error(errorMessage(e)),
    };
    if (move) update.mutate({ id: move.id, input }, options);
    else create.mutate(input, options);
  };

  return (
    <Sheet
      visible
      title={isIn ? t('spare.in') : t('spare.out')}
      onClose={onClose}
      footer={
        <>
          <Button kind="secondary" label={t('common.cancel')} onPress={onClose} style={{ flex: 1 }} />
          <Button label={t('save.save')} icon="checkmark" onPress={submit} loading={create.isPending || update.isPending} style={{ flex: 1 }} />
        </>
      }
    >
      <AppText tone="muted">{isIn ? t('spare.mv.descriptionIn') : t('spare.mv.descriptionOut')}</AppText>
      <Select label={t('spare.col.item')} value={itemId || null} options={selectable.map((i) => ({ value: i.id, label: `${i.name} (${i.unit})` }))} onChange={setItemId} placeholder={t('act.choose')} />
      {item ? (
        <AppText variant="caption" tone="muted">
          {t('spare.mv.inStock', { qty: formatNumber(item.balance, 3), unit: item.unit })}
        </AppText>
      ) : null}
      {errors.item ? (
        <AppText variant="caption" tone="danger">
          {errors.item}
        </AppText>
      ) : null}
      <DayBar value={date} onChange={setDate} />
      <Field label={item ? t('spare.mv.qtyUnit', { unit: item.unit }) : t('spare.col.qty')} value={amount} onChangeText={(v) => isValidDecimalInput(v) && setAmount(v)} keyboardType="decimal-pad" error={errors.qty} />
      <Field label={isIn ? t('spare.mv.from') : t('spare.mv.to')} value={party} onChangeText={setParty} />
      <Field label={t('col.note')} value={note} onChangeText={setNote} multiline />
    </Sheet>
  );
}
