import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient } from '../api/client';
import { responseIsCurrent, sessionEpoch } from '../api/sessionIsolation';
import { validLabPendingPage, type LabPendingPage } from './labPendingPage';
import { validPatientResultsPage, type PatientResultsPage } from './patientResultsPage';
import type { PendingTestOrder, TestResult } from '../types/lab';

export function usePendingTestOrders() {
  return useQuery({
    queryKey: ['test-orders', 'pending'],
    queryFn: async () => (await apiClient.get<PendingTestOrder[]>('/test-orders/pending')).data,
  });
}

/** Cursor-paged pending queue. Every page is validated; nothing is hidden without a visible hasMore/total state. */
export function usePendingTestOrderPages(identity: string) {
  return useInfiniteQuery({
    queryKey: ['test-orders', 'pending', 'page', identity, sessionEpoch()],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }): Promise<LabPendingPage> => {
      const response = await apiClient.get<unknown>('/test-orders/pending/page', { params: pageParam === null ? {} : { cursor: pageParam }, signal });
      if (!validLabPendingPage(response.data) || !responseIsCurrent(response.data)) throw new Error('Unverified pending lab queue response');
      return response.data;
    },
    getNextPageParam: (last: LabPendingPage) => (last.hasMore ? last.nextCursor : undefined),
    retry: false,
  });
}

/** Drop loaded pages and restart from page 1, so orders that sorted before a stored cursor become visible. */
export function useRestartPendingQueue() {
  const queryClient = useQueryClient();
  return () => queryClient.resetQueries({ queryKey: ['test-orders', 'pending', 'page'] });
}

export function usePatientTestResults(patientId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: ['patients', patientId, 'test-results'],
    queryFn: async () =>
      (await apiClient.get<TestResult[]>(`/patients/${patientId}/test-results`)).data,
    enabled: !!patientId && enabled,
  });
}

/** Cursor-paged completed results for one patient. Every page is validated; hasMore and the total stay visible. */
export function usePatientTestResultPages(patientId: string | undefined, enabled = true) {
  return useInfiniteQuery({
    queryKey: ['patients', patientId, 'test-results', 'page', sessionEpoch()],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam, signal }): Promise<PatientResultsPage> => {
      const response = await apiClient.get<unknown>(`/patients/${patientId}/test-results/page`, { params: pageParam === null ? {} : { cursor: pageParam }, signal });
      if (!validPatientResultsPage(response.data) || !responseIsCurrent(response.data)) throw new Error('Unverified patient results response');
      return response.data;
    },
    getNextPageParam: (last: PatientResultsPage) => (last.hasMore ? last.nextCursor : undefined),
    enabled: !!patientId && enabled,
    retry: false,
  });
}

/** Drop loaded pages and restart from page 1, so results completed after the first read become visible. */
export function useRestartPatientResults(patientId: string | undefined) {
  const queryClient = useQueryClient();
  return () => queryClient.resetQueries({ queryKey: ['patients', patientId, 'test-results', 'page'] });
}

export function useRecordTestResult() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({
      orderId,
      result,
      resultNotes,
    }: {
      orderId: string;
      result: string;
      resultNotes?: string;
    }) => (await apiClient.post(`/test-orders/${orderId}/result`, { result, resultNotes })).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['test-orders', 'pending'] });
      queryClient.invalidateQueries({ queryKey: ['patients'] });
    },
  });
}

export function useCreateTestOrder() {
  const queryClient = useQueryClient();
  return useMutation({
    retry: false,
    mutationFn: async (input: {
      patientId: string;
      encounterId: string;
      testType: 'lab' | 'radiology';
      testName: string;
    }) => (await apiClient.post('/test-orders', input)).data,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['test-orders'] });
    },
  });
}
