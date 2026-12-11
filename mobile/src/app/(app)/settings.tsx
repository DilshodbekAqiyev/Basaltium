import { Ionicons } from '@expo/vector-icons';
import { Stack } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText, Button, Card, ErrorState, Field, Loading, Screen, SectionTitle, Select, Toggle } from '@/components/ui';
import { useSaveSettings } from '@/features/settings/api';
import { nextCode } from '@/features/settings/codeLetter';
import { useUsers } from '@/features/users/api';
import { useSettings } from '@/hooks/useReference';
import type { MessageKey } from '@/i18n/messages';
import { useT } from '@/i18n/store';
import { ApiError, errorMessage } from '@/lib/api';
import { addedBrigadeNote } from '@/lib/labels';
import { usePalette } from '@/lib/theme';
import { toast } from '@/lib/toast';
import type { BrigadeSettings, ReportTexts, SettingsDto, WarehouseSettings } from '@/lib/types';

const COMMON = 'common';
const isSet = (v: unknown): boolean => typeof v === 'string' || Array.isArray(v);

type TextKey = { [K in keyof ReportTexts]: ReportTexts[K] extends string ? K : never }[keyof ReportTexts];
type ListKey = { [K in keyof ReportTexts]: ReportTexts[K] extends string[] ? K : never }[keyof ReportTexts];

const TEXT_FIELDS: TextKey[] = ['companyName', 'lineName', 'rawApproveWord', 'rawApproverLine', 'rawApprovalDateLine', 'productApproveWord', 'productApproverLine', 'productApproverLineRight', 'attendancePayTitle'];
const LIST_FIELDS: ListKey[] = ['rawSignatures', 'productSignatures', 'shiftHandoverSignatures', 'shiftChiefSignatures', 'receiptSignatures', 'attendanceSignatures', 'attendanceApproval'];

/** What a brigade's export actually carries: the common texts with the brigade's own fields on top. */
function effective(common: ReportTexts, overrides: Partial<ReportTexts> | undefined): ReportTexts {
  const merged: Record<string, unknown> = { ...common };
  for (const [key, v] of Object.entries(overrides ?? {})) if (isSet(v)) merged[key] = v;
  return merged as unknown as ReportTexts;
}

/** Signature lines left empty are dropped. */
function cleanTexts<T extends Partial<ReportTexts>>(texts: T): T {
  const out: Record<string, unknown> = { ...texts };
  for (const [k, v] of Object.entries(out)) if (Array.isArray(v)) out[k] = v.filter((l) => String(l).trim() !== '');
  return out as T;
}

function normalize(s: SettingsDto): SettingsDto {
  return {
    ...s,
    brigades: s.brigades.map((b) => ({ ...b, name: b.name.trim(), brigadierName: b.brigadierName.trim(), code: b.code.trim(), texts: b.texts && cleanTexts(b.texts) })),
    texts: cleanTexts(s.texts),
  };
}

/** Plant settings: brigades, warehouse managers and the texts printed on the Excel sheets. */
export default function SettingsScreen() {
  const t = useT();
  const settings = useSettings();
  return (
    <>
      <Stack.Screen options={{ title: t('set.title') }} />
      {settings.isPending ? (
        <Screen>
          <Loading />
        </Screen>
      ) : null}
      {settings.isError && !settings.data ? (
        <Screen>
          <ErrorState error={settings.error} onRetry={() => void settings.refetch()} />
        </Screen>
      ) : null}
      {settings.data ? <SettingsForm key={JSON.stringify(settings.data)} initial={settings.data} refetch={() => settings.refetch()} /> : null}
    </>
  );
}

function SettingsForm({ initial, refetch }: { initial: SettingsDto; refetch: () => Promise<unknown> }) {
  const t = useT();
  const [form, setForm] = useState<SettingsDto>(initial);
  const save = useSaveSettings();
  const isDirty = JSON.stringify(form) !== JSON.stringify(initial);
  const missingCode = form.brigades.some((b) => b.code.trim() === '');

  const submit = () => {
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

  const footer = (
    <View style={{ gap: 8 }}>
      <AppText variant="caption" tone="muted" style={{ textAlign: 'center' }}>
        {t('set.summary', { codes: `${form.warehouse.rawCode || '—'} · ${form.brigades.filter((b) => !b.test).map((b) => b.code || '?').join(' · ')}` })}
      </AppText>
      <View style={{ flexDirection: 'row', gap: 12 }}>
        {isDirty ? <Button kind="secondary" label={t('common.cancel')} onPress={() => setForm(initial)} style={{ flex: 1 }} /> : null}
        <Button label={t('save.save')} icon="checkmark" onPress={submit} disabled={!isDirty} loading={save.isPending} style={{ flex: 2 }} />
      </View>
    </View>
  );

  return (
    <Screen onRefresh={() => refetch()} footer={footer}>
      <BrigadesCard brigades={form.brigades} onChange={(brigades) => setForm((prev) => ({ ...prev, brigades }))} />
      <WarehouseCard value={form.warehouse} onChange={(warehouse) => setForm((prev) => ({ ...prev, warehouse }))} />
      <TextsCard value={form.texts} onChange={(texts) => setForm((prev) => ({ ...prev, texts }))} brigades={form.brigades} onBrigadesChange={(brigades) => setForm((prev) => ({ ...prev, brigades }))} />
    </Screen>
  );
}

/** Next unused number after every brigade ever shown here (added brigades start at 5). */
const nextBrigadeNumber = (brigades: BrigadeSettings[]): number => Math.max(4, ...brigades.map((b) => b.number)) + 1;

function BrigadesCard({ brigades, onChange }: { brigades: BrigadeSettings[]; onChange: (brigades: BrigadeSettings[]) => void }) {
  const t = useT();
  const [selected, setSelected] = useState<number>(brigades[0]?.number ?? 1);
  const users = useUsers();
  const current = brigades.find((b) => b.number === selected) ?? brigades[0];
  const patch = (number: number, next: Partial<BrigadeSettings>) => onChange(brigades.map((b) => (b.number === number ? { ...b, ...next } : b)));
  // Active brigadier accounts of a brigade: their full name can be taken as the brigadier's name.
  const brigadiersOf = (number: number) => (users.data ?? []).filter((u) => u.role === 'brigadier' && u.brigade === number && u.active);

  const add = () => {
    const number = nextBrigadeNumber(brigades);
    setSelected(number);
    onChange([...brigades, { number, name: t('brigade.number', { number }), brigadierName: '', code: 'Т', active: true, showInReports: false, showInDashboard: false, test: true }]);
  };

  // The server refuses to remove a brigade that has entries or users; it can be deactivated instead.
  const remove = (number: number) => {
    setSelected(brigades.find((b) => b.number !== number)?.number ?? 1);
    onChange(brigades.filter((b) => b.number !== number));
  };

  return (
    <View style={{ gap: 12 }}>
      <SectionTitle>{t('set.br.title')}</SectionTitle>
      <AppText variant="caption" tone="muted">
        {t('set.br.description')}
      </AppText>
      <Select
        label={t('set.br.pick')}
        value={String(current?.number ?? '')}
        options={brigades.map((b) => ({ value: String(b.number), label: `${b.name || t('brigade.number', { number: b.number })}${b.test ? t('set.br.extra') : ''}${b.active ? '' : t('set.br.inactive')}` }))}
        onChange={(v) => setSelected(Number(v))}
      />
      <Button kind="secondary" icon="add" label={t('set.br.addManual')} onPress={add} block />
      {current ? (
        <Card style={{ gap: 12 }} key={current.number}>
          {current.test ? (
            <AppText variant="caption" tone="muted">
              {addedBrigadeNote(current.showInReports)}
            </AppText>
          ) : null}
          <Field label={t('set.br.name')} value={current.name} onChangeText={(name) => patch(current.number, { name })} />
          {brigadiersOf(current.number).length > 0 ? (
            <Select
              label={t('set.br.user')}
              value={brigadiersOf(current.number).find((u) => u.fullName === current.brigadierName)?.id ?? null}
              options={brigadiersOf(current.number).map((u) => ({ value: u.id, label: u.fullName, hint: `@${u.username}` }))}
              onChange={(id) => {
                const user = brigadiersOf(current.number).find((u) => u.id === id);
                if (user) patch(current.number, { brigadierName: user.fullName, code: nextCode(current.brigadierName, user.fullName, current.code) });
              }}
              placeholder={t('set.br.userPick')}
            />
          ) : null}
          <Field label={t('set.br.brigadier')} value={current.brigadierName} onChangeText={(v) => patch(current.number, { brigadierName: v, code: nextCode(current.brigadierName, v, current.code) })} />
          <Field label={t('set.br.code')} value={current.code} onChangeText={(v) => patch(current.number, { code: v.slice(0, 3).toLocaleUpperCase() })} autoCapitalize="characters" />
          <Toggle label={current.showInReports ? t('set.br.showReports') : t('set.br.hideReports')} value={current.showInReports} onChange={(showInReports) => patch(current.number, { showInReports })} />
          <Toggle label={current.showInDashboard ? t('set.br.showDash') : t('set.br.hideDash')} value={current.showInDashboard} onChange={(showInDashboard) => patch(current.number, { showInDashboard })} />
          {current.test ? (
            <>
              <Toggle label={current.active ? t('usr.active') : t('set.br.inactiveHelp')} value={current.active} onChange={(active) => patch(current.number, { active })} />
              <Button kind="danger" icon="trash-outline" label={t('act.delete')} onPress={() => remove(current.number)} block />
            </>
          ) : null}
        </Card>
      ) : null}
    </View>
  );
}

type WhGroup = { title: MessageKey; nameKey: 'rawManagerName' | 'productManagerName'; headerKey: 'rawHeader' | 'productHeader'; codeKey: 'rawCode' | 'productCode' };
const WH_GROUPS: WhGroup[] = [
  { title: 'set.wh.raw', nameKey: 'rawManagerName', headerKey: 'rawHeader', codeKey: 'rawCode' },
  { title: 'set.wh.product', nameKey: 'productManagerName', headerKey: 'productHeader', codeKey: 'productCode' },
];

function WarehouseCard({ value, onChange }: { value: WarehouseSettings; onChange: (value: WarehouseSettings) => void }) {
  const t = useT();
  return (
    <View style={{ gap: 12 }}>
      <SectionTitle>{t('set.wh.title')}</SectionTitle>
      <AppText variant="caption" tone="muted">
        {t('set.wh.description')}
      </AppText>
      {WH_GROUPS.map((g) => (
        <Card key={g.nameKey} style={{ gap: 12 }}>
          <AppText variant="label">{t(g.title)}</AppText>
          <Field label={t('set.wh.manager')} value={value[g.nameKey]} onChangeText={(v) => onChange({ ...value, [g.nameKey]: v, [g.codeKey]: nextCode(value[g.nameKey], v, value[g.codeKey]) })} />
          <Field label={t('set.br.code')} value={value[g.codeKey]} onChangeText={(v) => onChange({ ...value, [g.codeKey]: v.slice(0, 3).toLocaleUpperCase() })} autoCapitalize="characters" />
          <Field label={t('set.wh.header')} value={value[g.headerKey]} onChangeText={(v) => onChange({ ...value, [g.headerKey]: v })} />
          <AppText variant="caption" tone="muted">
            {t('set.wh.headerHelp')}
          </AppText>
        </Card>
      ))}
    </View>
  );
}

function TextsCard({ value, onChange, brigades, onBrigadesChange }: { value: ReportTexts; onChange: (value: ReportTexts) => void; brigades: BrigadeSettings[]; onBrigadesChange: (brigades: BrigadeSettings[]) => void }) {
  const t = useT();
  // Labels and help live in the dictionary as `set.tf.<field>.label|help`.
  const fieldText = (key: TextKey | ListKey, part: 'label' | 'help') => t(`set.tf.${key}.${part}` as MessageKey);
  const [scope, setScope] = useState<string>(COMMON);
  const brigade = brigades.find((b) => String(b.number) === scope);
  const shown = brigade ? effective(value, brigade.texts) : value;
  const overridden = brigade ? Object.values(brigade.texts ?? {}).filter(isSet).length : 0;

  // A brigade saves the whole set it shows, so its texts stay its own when the common ones change later.
  const change = (next: ReportTexts) => {
    if (!brigade) return onChange(next);
    onBrigadesChange(brigades.map((b) => (b.number === brigade.number ? { ...b, texts: next } : b)));
  };

  return (
    <View style={{ gap: 12 }}>
      <SectionTitle>{t('set.tx.title')}</SectionTitle>
      <AppText variant="caption" tone="muted">
        {t('set.tx.description')}
      </AppText>
      <Select
        label={t('set.tx.scope')}
        value={scope}
        options={[{ value: COMMON, label: t('set.tx.common') }, ...brigades.map((b) => ({ value: String(b.number), label: b.name || t('brigade.number', { number: b.number }) }))]}
        onChange={setScope}
      />
      {brigade ? (
        <Button kind="secondary" icon="refresh" label={`${t('set.tx.reset')}${overridden > 0 ? ` (${overridden})` : ''}`} disabled={overridden === 0} onPress={() => onBrigadesChange(brigades.map((b) => (b.number === brigade.number ? { ...b, texts: {} } : b)))} block />
      ) : null}
      {TEXT_FIELDS.map((key) => (
        <View key={key} style={{ gap: 4 }}>
          <Field label={fieldText(key, 'label')} value={shown[key]} onChangeText={(v) => change({ ...shown, [key]: v })} />
          <AppText variant="caption" tone="muted">
            {fieldText(key, 'help')}
          </AppText>
        </View>
      ))}
      {LIST_FIELDS.map((key) => (
        <LinesField
          key={key}
          label={fieldText(key, 'label')}
          help={fieldText(key, 'help')}
          values={shown[key]}
          onChange={(next) => change({ ...shown, [key]: next, ...(key === 'productSignatures' ? { productSignaturesRight: next } : {}) })}
        />
      ))}
    </View>
  );
}

/** Editable list of text lines (signature lines in the export). */
function LinesField({ label, help, values, onChange }: { label: string; help: string; values: string[]; onChange: (values: string[]) => void }) {
  const t = useT();
  const palette = usePalette();
  return (
    <Card style={{ gap: 8 }}>
      <AppText variant="label">{label}</AppText>
      <AppText variant="caption" tone="muted">
        {help}
      </AppText>
      {values.map((value, index) => (
        <View key={index} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
          <Field style={{ flex: 1 }} label={t('set.list.lineAria', { label, number: index + 1 })} value={value} onChangeText={(v) => onChange(values.map((x, i) => (i === index ? v : x)))} />
          <Pressable accessibilityRole="button" accessibilityLabel={t('set.list.removeAria', { number: index + 1 })} hitSlop={10} onPress={() => onChange(values.filter((_, i) => i !== index))} style={{ height: 48, justifyContent: 'center' }}>
            <Ionicons name="close" size={24} color={palette.danger} />
          </Pressable>
        </View>
      ))}
      <Button kind="secondary" icon="add" label={t('set.list.add')} onPress={() => onChange([...values, ''])} block />
    </Card>
  );
}
