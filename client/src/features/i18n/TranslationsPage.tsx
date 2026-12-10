import { Languages, RotateCcw } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toast } from 'sonner';
import { PageHeader } from '@/components/common/PageHeader';
import { EmptyState } from '@/components/common/States';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { MESSAGE_KEYS } from '@/i18n/messages';
import {
  defaultText,
  LANGUAGE_NAMES,
  LANGUAGES,
  translateKey,
  useOverrides,
  useT,
  type Language,
  type MessageKey,
} from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { useResetTranslation, useSaveTranslation } from './api';

const PAGE_SIZE = 40;
const ALL_GROUPS = '__all';

const groupOf = (key: string): string => key.split('.')[0] ?? key;
const GROUPS = [...new Set(MESSAGE_KEYS.map(groupOf))].sort();

type CellProps = { language: Language; messageKey: MessageKey; text: string; isEdited: boolean };

/** One editable text. Saves when the field loses focus and the text changed. */
function TranslationCell({ language, messageKey, text, isEdited }: CellProps) {
  const t = useT();
  const [draft, setDraft] = useState(text);
  const save = useSaveTranslation();
  const reset = useResetTranslation();

  const handleBlur = () => {
    if (draft === text) return;
    save.mutate(
      { language, key: messageKey, value: draft },
      {
        onSuccess: () => toast.success(t('i18n.saved')),
        onError: (error) => {
          setDraft(text);
          toast.error(errorMessage(error));
        },
      },
    );
  };

  const handleReset = () => {
    reset.mutate(
      { language, key: messageKey },
      {
        onSuccess: () => toast.success(t('i18n.restored')),
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  };

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <Label className="text-xs font-medium text-muted-foreground">{LANGUAGE_NAMES[language]}</Label>
        {isEdited && (
          <div className="flex items-center gap-1">
            <Badge variant="secondary">{t('i18n.edited')}</Badge>
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={t('i18n.reset')}
              title={t('i18n.reset')}
              disabled={reset.isPending}
              onClick={handleReset}
            >
              <RotateCcw />
            </Button>
          </div>
        )}
      </div>
      <Textarea
        lang={language}
        rows={2}
        value={draft}
        disabled={save.isPending}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={handleBlur}
      />
    </div>
  );
}

function matches(key: MessageKey, needle: string): boolean {
  if (key.toLowerCase().includes(needle)) return true;
  return LANGUAGES.some((language) => translateKey(key, undefined, language).toLowerCase().includes(needle));
}

export default function TranslationsPage() {
  const t = useT();
  const overrides = useOverrides();
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState(ALL_GROUPS);
  const [onlyEdited, setOnlyEdited] = useState(false);
  const [limit, setLimit] = useState(PAGE_SIZE);

  const isEditedKey = (key: MessageKey) => LANGUAGES.some((language) => overrides[language][key] !== undefined);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return MESSAGE_KEYS.filter((key) => {
      if (group !== ALL_GROUPS && groupOf(key) !== group) return false;
      if (onlyEdited && !LANGUAGES.some((language) => overrides[language][key] !== undefined)) return false;
      return needle === '' || matches(key, needle);
    });
  }, [search, group, onlyEdited, overrides]);

  const visible = filtered.slice(0, limit);
  const resetLimit = () => setLimit(PAGE_SIZE);

  return (
    <div>
      <PageHeader title={t('i18n.title')} description={t('i18n.subtitle')} />
      <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_14rem_auto] sm:items-center">
        <Input
          value={search}
          placeholder={t('i18n.search')}
          aria-label={t('i18n.search')}
          onChange={(event) => {
            setSearch(event.target.value);
            resetLimit();
          }}
        />
        <Select
          value={group}
          onValueChange={(value) => {
            setGroup(value);
            resetLimit();
          }}
        >
          <SelectTrigger className="w-full" aria-label={t('i18n.group')}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL_GROUPS}>{t('i18n.allGroups')}</SelectItem>
            {GROUPS.map((name) => (
              <SelectItem key={name} value={name}>
                {name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Label className="flex items-center gap-2 text-sm">
          <Switch
            checked={onlyEdited}
            onCheckedChange={(checked) => {
              setOnlyEdited(checked);
              resetLimit();
            }}
          />
          {t('i18n.onlyEdited')}
        </Label>
      </div>
      <p className="mb-1 text-sm text-muted-foreground">
        {t('i18n.count', { shown: visible.length, total: filtered.length })}
      </p>
      <p className="mb-4 text-xs text-muted-foreground">{t('i18n.placeholderHint')}</p>

      {filtered.length === 0 && <EmptyState icon={Languages} title={t('i18n.empty')} description={t('i18n.emptyHint')} />}

      <div className="space-y-3">
        {visible.map((key) => (
          <Card key={key} className="gap-3 p-4">
            <div className="flex items-center gap-2">
              <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{key}</code>
              {isEditedKey(key) && <Badge variant="secondary">{t('i18n.edited')}</Badge>}
            </div>
            <div className="grid gap-3 lg:grid-cols-3">
              {LANGUAGES.map((language) => {
                const edited = overrides[language][key];
                return (
                  <TranslationCell
                    // A saved or reset text changes `text`, so the cell remounts with the new draft.
                    key={`${language}:${edited ?? ''}`}
                    language={language}
                    messageKey={key}
                    text={edited ?? defaultText(language, key)}
                    isEdited={edited !== undefined}
                  />
                );
              })}
            </div>
          </Card>
        ))}
      </div>

      {filtered.length > visible.length && (
        <div className="mt-4 flex justify-center">
          <Button variant="outline" onClick={() => setLimit((current) => current + PAGE_SIZE)}>
            {t('i18n.more', { count: Math.min(PAGE_SIZE, filtered.length - visible.length) })}
          </Button>
        </div>
      )}
    </div>
  );
}
