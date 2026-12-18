import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import type { Shift } from '@/lib/types';

export const DOWNTIME_REASONS = ['equipment', 'power', 'raw', 'repair', 'other'] as const;
export type DowntimeReason = (typeof DOWNTIME_REASONS)[number];
export const SCRAP_REASONS = ['crack', 'size', 'chip', 'moisture', 'other'] as const;
export type ScrapReason = (typeof SCRAP_REASONS)[number];

export interface PlanProgressDto {
  planTons: number | null;
  actualTons: number;
  percent: number | null;
  forecastTons: number | null;
  daysElapsed: number;
  daysInMonth: number;
}

export interface DowntimeItemDto {
  id: string;
  date: string;
  shift: Shift;
  brigade: number;
  minutes: number;
  reason: DowntimeReason;
  note: string;
  author: string;
}

export interface DowntimeMonthDto {
  totalMinutes: number;
  byReason: { reason: DowntimeReason; minutes: number; count: number }[];
  byBrigade: { brigade: number; minutes: number }[];
  items: DowntimeItemDto[];
}

export interface DowntimeInput {
  date: string;
  shift: Shift;
  brigade: number;
  minutes: number;
  reason: DowntimeReason;
  note: string;
}

export interface ScrapItemDto {
  id: string;
  date: string;
  shift: Shift;
  brigade: number;
  product: string;
  productName: string;
  packs: number;
  reason: ScrapReason;
  note: string;
  author: string;
}

export interface ScrapMonthDto {
  totalPacks: number;
  byReason: { reason: ScrapReason; packs: number }[];
  byBrigade: { brigade: number; packs: number }[];
  items: ScrapItemDto[];
}

export interface ScrapInput {
  date: string;
  shift: Shift;
  brigade: number;
  product: string;
  packs: number;
  reason: ScrapReason;
  note: string;
}

export interface CustomerBalanceDto {
  customer: string;
  sold: number;
  paid: number;
  debt: number;
  unpriced: number;
  lastSaleDate: string | null;
  lastPaymentDate: string | null;
}

export interface DebtsDto {
  totalDebt: number;
  customers: CustomerBalanceDto[];
}

export interface PaymentDto {
  id: string;
  customer: string;
  date: string;
  amount: number;
  note: string;
  author: string;
}

export interface PaymentInput {
  customer: string;
  date: string;
  amount: number;
  note: string;
}

export function usePlan(year: number, month: number, enabled = true) {
  return useQuery({
    queryKey: ['plan', year, month],
    queryFn: ({ signal }) => api.get<PlanProgressDto>('/plan', { year, month }, signal),
    enabled,
  });
}

export function useSavePlan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: { year: number; month: number; tons: number }) => api.put<PlanProgressDto>('/plan', input),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['plan'] }),
  });
}

export function useDowntime(year: number, month: number) {
  return useQuery({
    queryKey: ['downtime', year, month],
    queryFn: ({ signal }) => api.get<DowntimeMonthDto>('/downtime', { year, month }, signal),
  });
}

export function useCreateDowntime() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: DowntimeInput) => api.post<{ id: string }>('/downtime', input),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['downtime'] }),
  });
}

export function useDeleteDowntime() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<Record<string, never>>(`/downtime/${id}`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['downtime'] }),
  });
}

export function useScrap(year: number, month: number) {
  return useQuery({
    queryKey: ['scrap', year, month],
    queryFn: ({ signal }) => api.get<ScrapMonthDto>('/scrap', { year, month }, signal),
  });
}

export function useCreateScrap() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ScrapInput) => api.post<{ id: string }>('/scrap', input),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['scrap'] }),
  });
}

export function useDeleteScrap() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<Record<string, never>>(`/scrap/${id}`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['scrap'] }),
  });
}

export function useDebts() {
  return useQuery({
    queryKey: ['debts'],
    queryFn: ({ signal }) => api.get<DebtsDto>('/debts', undefined, signal),
  });
}

export function usePayments(customer: string | null) {
  return useQuery({
    queryKey: ['debts', 'payments', customer],
    queryFn: ({ signal }) => api.get<{ items: PaymentDto[] }>('/debts/payments', customer ? { customer } : undefined, signal),
  });
}

export function useAddPayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: PaymentInput) => api.post<{ id: string }>('/debts/payments', input),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['debts'] }),
  });
}

export function useDeletePayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<Record<string, never>>(`/debts/payments/${id}`),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ['debts'] }),
  });
}
