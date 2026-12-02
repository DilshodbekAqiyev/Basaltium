import { useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { catalogKey } from '@/hooks/useReference';
import type { CatalogDto, ProductDto, ProductInput, RawMaterialDto, RawMaterialInput } from '@/lib/types';

export type CatalogKind = 'raws' | 'products';

interface KindMap {
  raws: { dto: RawMaterialDto; input: RawMaterialInput };
  products: { dto: ProductDto; input: ProductInput };
}

/** Catalog changes reshape every derived view: shift lists, periods, the dashboard and reports. */
function invalidateCatalogViews(qc: QueryClient): void {
  for (const queryKey of [catalogKey, ['shift-list'], ['period'], ['dashboard'], ['report']]) {
    void qc.invalidateQueries({ queryKey });
  }
}

function useCatalogMutation<TVars, TResult>(fn: (vars: TVars) => Promise<TResult>) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => invalidateCatalogViews(qc),
  });
}

export function useCreateItem<K extends CatalogKind>(kind: K) {
  return useCatalogMutation((input: KindMap[K]['input']) => api.post<KindMap[K]['dto']>(`/catalog/${kind}`, input));
}

export function useUpdateItem<K extends CatalogKind>(kind: K) {
  return useCatalogMutation(({ id, patch }: { id: string; patch: Partial<KindMap[K]['input']> }) =>
    api.patch<KindMap[K]['dto']>(`/catalog/${kind}/${id}`, patch),
  );
}

export function useUpdateNorms() {
  return useCatalogMutation((norms: { id: string; norm: number | null; unit?: string }[]) => api.put<RawMaterialDto[]>('/catalog/raws/norms', { norms }));
}

export function useDeleteItem(kind: CatalogKind) {
  return useCatalogMutation((id: string) => api.delete<Record<string, never>>(`/catalog/${kind}/${id}`));
}

export function useReorderItems<K extends CatalogKind>(kind: K) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (ids: string[]) => api.put<KindMap[K]['dto'][]>(`/catalog/${kind}/reorder`, { ids }),
    onMutate: async (ids) => {
      await qc.cancelQueries({ queryKey: catalogKey });
      const previous = qc.getQueryData<CatalogDto>(catalogKey);
      if (previous) {
        const list = previous[kind] as { id: string; order: number }[];
        const reordered = ids
          .map((id, index) => {
            const found = list.find((item) => item.id === id);
            return found ? { ...found, order: index + 1 } : null;
          })
          .filter((item) => item !== null);
        qc.setQueryData<CatalogDto>(catalogKey, { ...previous, [kind]: reordered });
      }
      return { previous };
    },
    onError: (_error, _ids, context) => {
      if (context?.previous) qc.setQueryData(catalogKey, context.previous);
    },
    onSettled: () => invalidateCatalogViews(qc),
  });
}
