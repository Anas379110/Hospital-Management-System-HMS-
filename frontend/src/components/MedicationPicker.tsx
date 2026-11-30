import { useEffect, useMemo, useRef, useState, type HTMLAttributes } from 'react';
import { Alert, Autocomplete, Box, Button, CircularProgress, Paper, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../hooks/useAuth';
import { useMedicationSearch } from '../hooks/usePharmacy';
import { flattenMedicationPages, withSelected } from '../hooks/medicationSearchPage';
import type { Medication } from '../types/pharmacy';

interface FooterProps extends HTMLAttributes<HTMLElement> { footer?: { shown: number; total: number; hasMore: boolean; error: boolean; fetching: boolean; loaded: boolean; more: () => void; retry: () => void } }
/** Stable component type (defined once) so the open list is not remounted on each render. */
function PickerPaper({ children, footer, ...rest }: FooterProps) {
  const { t } = useTranslation();
  return (
    <Paper {...rest}>
      {children}
      {footer && (footer.shown > 0 || footer.error) && (
        <Box sx={{ px: 2, py: 1, display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }} onMouseDown={e => e.preventDefault()}>
          {footer.error ? (footer.shown > 0 && <Typography variant="body2" color="error">{t('medicationPicker.error')}</Typography>)
            : footer.loaded && <Typography variant="body2" color="text.secondary">{t('medicationPicker.shown', { shown: footer.shown, total: footer.total })} {footer.hasMore && t('medicationPicker.typeToNarrow')}</Typography>}
          {footer.hasMore && <Button size="small" disabled={footer.fetching} onClick={footer.more}>{t('medicationPicker.showMore')}</Button>}
          {footer.error && <Button size="small" onClick={footer.retry}>{t('medicationPicker.retry')}</Button>}
        </Box>
      )}
    </Paper>
  );
}

/** Searchable inventory picker. The selected medication is held by the caller, so it survives later searches. */
export default function MedicationPicker({ label, value, onChange, onQueryChange, showUnit = false }: { label: string; value: Medication | null; onChange: (medication: Medication | null) => void; onQueryChange?: () => void; showUnit?: boolean }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const fieldRef = useRef<HTMLDivElement>(null), focusedRef = useRef(false);
  const [input, setInput] = useState(''), [query, setQuery] = useState(''), [debounced, setDebounced] = useState(''), [open, setOpen] = useState(false);
  // `input` is what the field shows (it resets to the selected name on pick or blur). `query` is only what the user typed, so a reset never narrows the search.
  useEffect(() => { const timer = window.setTimeout(() => setDebounced(query.trim()), 300); return () => window.clearTimeout(timer); }, [query]);
  const search = useMedicationSearch(JSON.stringify(user), debounced, true);
  const pages = search.data?.pages;
  const loaded = useMemo(() => (pages ? flattenMedicationPages(pages) : []), [pages]);
  const total = pages ? pages[pages.length - 1].matchTotal : 0;
  const hasMore = !!pages && pages[pages.length - 1].hasMore;
  // Fresher server data replaces a stale copy of the selected row (stock changes after adjust or dispense).
  const fresh = value ? loaded.find(item => item.id === value.id) ?? value : null;
  const options = withSelected(loaded, fresh);
  const typing = query.trim() !== debounced;
  return (
    <>
      <Autocomplete<Medication>
        fullWidth
        options={options}
        value={fresh}
        onChange={(_, next) => { onChange(next); setInput(next?.name ?? ''); setQuery(''); }}
        onFocus={() => { focusedRef.current = true; }}
        onBlur={() => { focusedRef.current = false; }}
        inputValue={input}
        onInputChange={(_, next, reason) => {
          // While the user is typing a new search, MUI resets the field to the picked name each time results change. Keep their text; blur and pick restore the name.
          if (reason === 'reset' && focusedRef.current && query !== '') return;
          setInput(next); if (reason === 'input') { setQuery(next); onQueryChange?.(); } else if (reason === 'clear') setQuery(''); }}
        open={open}
        // Bring the field to the top so the list and its footer (count, Show more) open fully inside the viewport.
        onOpen={() => { setOpen(true); window.setTimeout(() => fieldRef.current?.scrollIntoView({ block: 'start', behavior: 'instant' as ScrollBehavior }), 0); }}
        onClose={() => setOpen(false)}
        // Keyboard users cannot reach the Show more button, so moving onto the last loaded row loads the next page.
        onHighlightChange={(_, option, reason) => { if (reason === 'keyboard' && option && hasMore && !search.isFetchingNextPage && loaded[loaded.length - 1]?.id === option.id) void search.fetchNextPage(); }}
        // The selected row is kept as a valid option but is only listed when the current search returned it.
        filterOptions={items => items.filter(item => loaded.some(row => row.id === item.id))}
        isOptionEqualToValue={(a, b) => a.id === b.id}
        getOptionLabel={m => m.name}
        loading={search.isFetching || typing}
        loadingText={t('medicationPicker.loading')}
        noOptionsText={search.isError ? t('medicationPicker.error') : t('medicationPicker.noMatch')}
        ListboxProps={{ style: { maxHeight: '50vh' } }}
        PaperComponent={PickerPaper}
        componentsProps={{ paper: { footer: { shown: loaded.length, total, hasMore, error: search.isError, fetching: search.isFetchingNextPage, loaded: !!search.data, more: () => void search.fetchNextPage(), retry: () => void search.refetch() } } as FooterProps }}
        renderOption={(props, m) => (
          <li {...props} key={m.id} title={m.name} style={{ ...props.style, display: 'flex', gap: 8, justifyContent: 'space-between' }}>
            <span style={{ overflowWrap: 'anywhere', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{m.name}</span>
            <span style={{ flexShrink: 0, whiteSpace: 'nowrap' }}>{showUnit ? `${t('pharmacy.available')}: ${m.currentStock} ${m.unit}` : `(${m.currentStock})`}</span>
          </li>
        )}
        renderInput={params => <TextField {...params} ref={fieldRef} margin="normal" label={label} placeholder={t('medicationPicker.search')}
          InputProps={{ ...params.InputProps, endAdornment: <>{search.isFetching ? <CircularProgress size={16} /> : null}{params.InputProps.endAdornment}</> }} />}
      />
      {search.isError && !search.isFetching && !open && <Alert severity="warning" role="alert" sx={{ mb: 1 }}>{t('medicationPicker.error')}</Alert>}
    </>
  );
}
