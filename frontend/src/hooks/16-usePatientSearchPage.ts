import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { apiClient, getApiErrorCode } from '../api/client';
import { responseIsCurrent, sessionEpoch } from '../api/sessionIsolation';
import type { PatientSearchPage } from './patientSearchPage';
import { validSearchPage } from './patientSearchPage';
export function usePatientSearchPage(search: string, identity: string) {
  const client = useQueryClient();
  const canonical = search.trim();
  const scope = JSON.stringify([identity, sessionEpoch(), canonical]);
  const [navigation, setNavigation] = useState<{ scope: string; stack: (string | null)[] }>({ scope, stack: [null] });
  if (navigation.scope !== scope) setNavigation({ scope, stack: [null] });
  const stack = navigation.scope === scope ? navigation.stack : [null];
  const cursor = stack[stack.length - 1];
  const [accepted, setAccepted] = useState<{ scope: string; stack: (string | null)[]; page: PatientSearchPage } | null>(null);
  if (accepted && accepted.scope !== scope) setAccepted(null);
  const currentScope = useRef(scope); currentScope.current = scope;
  const query = useQuery({
    queryKey: ['patients', 'search-page', scope, cursor],
    queryFn: async ({ signal }) => {
      const response = await apiClient.get<unknown>('/patients/search', { params: { search: canonical, ...(cursor === null ? {} : { cursor }) }, signal });
      if (!validSearchPage(response.data) || !responseIsCurrent(response.data)) throw new Error('Unverified patient search response');
      return response.data;
    },
    enabled: canonical.length >= 1 && canonical.length <= 80,
    retry: false, structuralSharing: false, staleTime: 0, gcTime: 0, refetchOnWindowFocus: false,
  });
  useEffect(() => {
    if (query.data && responseIsCurrent(query.data) && currentScope.current === scope) setAccepted({ scope, stack, page: query.data });
  // Cursor and scope identify this exact response; stack is navigation history, not data.
  }, [query.data, scope, cursor]);
  useEffect(() => client.getQueryCache().subscribe(event => {
    if (event.type === 'updated' && event.action.type === 'invalidate' && event.query.queryKey[0] === 'patients') {
      setNavigation({ scope: currentScope.current, stack: [null] }); setAccepted(null);
    }
  }), [client]);
  const shown = accepted?.scope === scope ? accepted : null;
  const boundaryError = getApiErrorCode(query.error) === 'PATIENT_SEARCH_UNSUPPORTED_CURSOR_BOUNDARY';
  return {
    page: shown?.page, pageNumber: shown?.stack.length ?? 1,
    loading: query.isFetching, error: query.isError, boundaryError,
    priorPage: !!shown && (query.isError || query.isFetching) && JSON.stringify(shown.stack) !== JSON.stringify(stack),
    canNext: !!shown?.page.hasMore && !query.isFetching && !query.isError,
    canPrevious: (shown?.stack.length ?? 1) > 1 && !query.isFetching,
    next: () => { if (shown?.page.nextCursor && !query.isFetching && !query.isError) setNavigation({ scope, stack: [...shown.stack, shown.page.nextCursor] }); },
    previous: () => { if (shown && shown.stack.length > 1 && !query.isFetching) setNavigation({ scope, stack: shown.stack.slice(0, -1) }); },
    retry: () => { if (!boundaryError) void query.refetch(); },
    refresh: () => { setAccepted(null); setNavigation({ scope, stack: [null] }); void client.invalidateQueries({ queryKey: ['patients', 'search-page', scope] }); },
  };
}
