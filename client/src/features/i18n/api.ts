import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { defaultText, setOverride, setOverrides, type Language, type MessageKey } from '@/i18n/store';
import { api } from '@/lib/api';

export const i18nKey = ['i18n'] as const;

type OverridesResponse = { overrides: unknown };

/** Loads the edited texts from the server and pushes them into the translation store. Mounted once, app-wide. */
export function useTranslationSync(): void {
  const { data } = useQuery({
    queryKey: i18nKey,
    queryFn: ({ signal }) => api.get<OverridesResponse>('/i18n', undefined, signal),
  });
  useEffect(() => {
    if (data) setOverrides(data.overrides);
  }, [data]);
}

type SaveInput = { language: Language; key: MessageKey; value: string };

/** Saves one text. An empty text, or one equal to the shipped text, removes the edit instead. */
export function useSaveTranslation() {
  return useMutation({
    mutationFn: async ({ language, key, value }: SaveInput) => {
      const text = value.trim();
      if (text === '' || text === defaultText(language, key)) {
        await api.delete(`/i18n?lang=${language}&key=${encodeURIComponent(key)}`);
        return { language, key, value: null };
      }
      await api.put('/i18n', { lang: language, key, value: text });
      return { language, key, value: text };
    },
    onSuccess: ({ language, key, value }) => setOverride(language, key, value),
  });
}

/** Drops the edit of one text so the shipped text shows again. */
export function useResetTranslation() {
  return useMutation({
    mutationFn: async ({ language, key }: Omit<SaveInput, 'value'>) => {
      await api.delete(`/i18n?lang=${language}&key=${encodeURIComponent(key)}`);
      return { language, key };
    },
    onSuccess: ({ language, key }) => setOverride(language, key, null),
  });
}
