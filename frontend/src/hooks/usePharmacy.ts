import { lowStockQueryKey, readLowStock } from './lowStockQuery';
import { sendMedicationCreate } from '../api/medicationCreateWrite';
import { type CreateMedicationInput } from '../components/medicationCreate';
import { responseIsCurrent } from '../api/sessionIsolation';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { sessionEpoch } from '../api/sessionIsolation';
import { validMedicationSearchPage, type MedicationSearchPage } from './medicationSearchPage';
import { validRxPendingPage, type RxPendingPage } from './rxPendingPage';
import { apiClient } from '../api/client';
import type { Medication, PendingPrescription } from '../types/pharmacy';

export function useMedications() {
  return useQuery({
    queryKey: ['medications'],
    queryFn: async () => (await apiClient.get<Medication[]>('/medications')).data,
  });
}

/** Server-side name search, 20 rows per page. Every page is validated; hidden matches are always visible through matchTotal. */
export function useMedicationSearch(identity: string, search: string, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: ['medications', 'search', identity, sessionEpoch(), search],
    enabled,
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }): Promise<MedicationSearchPage> => {
      const params: Record<string, string> = {};
      if (search !== '') params.search = search;
      if (pageParam !== null) params.cursor = pageParam;
      const response = await apiClient.get<unknown>('/medications/search', { params, signal });
      if (!validMedicationSearchPage(response.data) || !responseIsCurrent(response.data)) throw new Error('Unverified medication search response');
      return response.data;
    },
    getNextPageParam: (last: MedicationSearchPage) => (last.hasMore ? last.nextCursor : undefined),
    retry: false,
  });
}

export function usePendingPrescriptions() {
  return useQuery({
    queryKey: ['prescriptions', 'pending'],
    queryFn: async () =>
      (await apiClient.get<PendingPrescription[]>('/prescriptions/pending')).data,
  });
}

/** Cursor-paged pending prescription queue. Every page is validated; nothing is hidden without a visible hasMore/total state. */
export function usePendingPrescriptionPages(identity: string) {
  return useInfiniteQuery({
    queryKey: ['prescriptions', 'pending', 'page', identity, sessionEpoch()],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }): Promise<RxPendingPage> => {
      const response = await apiClient.get<unknown>('/prescriptions/pending/page', { params: pageParam === null ? {} : { cursor: pageParam }, signal });
      if (!validRxPendingPage(response.data) || !responseIsCurrent(response.data)) throw new Error('Unverified pending prescription queue response');
      return response.data;
    },
    getNextPageParam: (last: RxPendingPage) => (last.hasMore ? last.nextCursor : undefined),
    retry: false,
  });
}

/** Drop loaded pages and restart from page 1, so prescriptions that sorted before a stored cursor become visible. */
export function useRestartPendingPrescriptions() {
  const queryClient = useQueryClient();
  return () => queryClient.resetQueries({ queryKey: ['prescriptions', 'pending', 'page'] });
}

export function useDispensePrescription() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      prescriptionId,
      medicationId,
      quantityDispensed,
    }: {
      prescriptionId: string;
      medicationId: string;
      quantityDispensed: number;
    }) => {
      const res = await apiClient.post(`/prescriptions/${prescriptionId}/dispense`, {
        medicationId,
        quantityDispensed,
      });
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['prescriptions', 'pending'] });
      queryClient.invalidateQueries({ queryKey: ['medications'] });
    },
  });
}

export function useAdjustStock() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, ...data }: { id: string; delta: number; reasonCode: 'restock' | 'correction' | 'disposal' }) => (await apiClient.patch(`/medications/${id}/stock`, data)).data,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['medications'] }),
  });
}

export function useCreateMedication() {
  const queryClient = useQueryClient();
  return useMutation({
    retry: false,
    mutationFn: (request: { input: CreateMedicationInput; userId: string; epoch: number }) => sendMedicationCreate(request),
    onSuccess: medication => { if (responseIsCurrent(medication)) void queryClient.invalidateQueries({ queryKey: ['medications'] }); },
  });
}

export function useLowStock() {
  return useQuery({ queryKey: lowStockQueryKey, queryFn: ({ signal }) => readLowStock(signal) });
}
