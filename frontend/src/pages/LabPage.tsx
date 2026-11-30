import { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { usePendingTestOrderPages, useRecordTestResult, useRestartPendingQueue } from '../hooks/useLab';
import { flattenLabPages } from '../hooks/labPendingPage';
import { useAuth } from '../hooks/useAuth';
import { useTranslation } from 'react-i18next';
import { getApiErrorCode, getApiErrorMessage } from '../api/client';
import type { PendingTestOrder } from '../types/lab';



export default function LabPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const queue = usePendingTestOrderPages(JSON.stringify(user));
  const isLoading = queue.isLoading;
  const pending = queue.data ? flattenLabPages(queue.data.pages) : undefined;
  const lastPage = queue.data?.pages[queue.data.pages.length - 1];
  const recordResult = useRecordTestResult();
  const restartQueue = useRestartPendingQueue();

  const [dialogOrder, setDialogOrder] = useState<PendingTestOrder | null>(null);
  const [result, setResult] = useState('');
  const [resultNotes, setResultNotes] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit() {
    if (!dialogOrder || !result) return;
    setError(null);
    try {
      await recordResult.mutateAsync({ orderId: dialogOrder.id, result, resultNotes });
      setDialogOrder(null);
      setResult('');
      setResultNotes('');
    } catch (err) {
      setError(getApiErrorCode(err) === 'AUDIT_PERSISTENCE_FAILED' ? t('departments.auditFailure') : getApiErrorMessage(err, t('errors.generic')));
    }
  }

  return (
    <Box sx={{ p: { xs: 2, sm: 4 } }} maxWidth={760} mx="auto">
      <Typography variant="h5" fontWeight={700} mb={3}>
        {t('lab.title')}
      </Typography>

      {isLoading && <CircularProgress />}

      {queue.isError && !queue.data && (
        <Alert severity="error" sx={{ mb: 2 }} action={<Button color="inherit" size="small" onClick={() => void queue.refetch()}>{t('lab.retry')}</Button>}>
          {t('lab.loadError')}
        </Alert>
      )}

      {!isLoading && pending && pending.length === 0 && (
        <Typography color="text.secondary">{t('lab.empty')}</Typography>
      )}

      <Stack gap={2}>
        {pending?.map((order) => (
          <Card key={order.id} variant="outlined">
            <CardContent
              sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 2 }}
            >
              <Box sx={{ flex: '1 1 240px', minWidth: 0 }}>
                <Typography fontWeight={600}>
                  {order.patient.fullName} — {order.patient.mrn}
                </Typography>
                <Typography color="text.secondary">{order.testName}</Typography>
                <Stack direction="row" gap={1} mt={1} flexWrap="wrap">
                  <Chip label={t(`emr.${order.testType}`)} size="small" />
                  <Chip label={`${t('pharmacy.doctor')}: ${order.orderedByUser.fullName}`} size="small" />
                </Stack>
              </Box>
              <Button variant="contained" sx={{ flexShrink: 0, whiteSpace: 'nowrap' }} onClick={() => setDialogOrder(order)}>
                {t('lab.record')}
              </Button>
            </CardContent>
          </Card>
        ))}
      </Stack>

      {pending && lastPage && pending.length > 0 && (
        <Box component="nav" aria-label={t('lab.queuePages')} display="flex" flexWrap="wrap" alignItems="center" gap={1} mt={2}>
          <Typography role="status">
            {t('lab.shown', { shown: pending.length, total: Math.max(lastPage.pendingTotal, pending.length) })} {t(lastPage.hasMore ? 'lab.moreAvailable' : 'lab.queueEnd')}
          </Typography>
          {queue.hasNextPage && (
            <Button variant="outlined" disabled={queue.isFetchingNextPage} onClick={() => void queue.fetchNextPage()}>
              {t('lab.loadMore')}
            </Button>
          )}
          <Button disabled={queue.isFetching} onClick={() => void restartQueue()}>
            {t('lab.refresh')}
          </Button>
          {queue.isFetchNextPageError && <Alert severity="error">{t('lab.loadError')}</Alert>}
          <Typography variant="body2" color="text.secondary" sx={{ flexBasis: '100%' }}>{t('lab.liveNote')}</Typography>
        </Box>
      )}

      <Dialog open={!!dialogOrder} onClose={() => setDialogOrder(null)} fullWidth maxWidth="sm">
        <DialogTitle>{t('lab.record')} {dialogOrder?.testName}</DialogTitle>
        <DialogContent>
          <TextField
            fullWidth
            margin="normal"
            label={t('lab.result')}
            multiline
            minRows={3}
            value={result}
            onChange={(e) => setResult(e.target.value)}
          />
          <TextField
            fullWidth
            margin="normal"
            label={t('lab.notes')}
            value={resultNotes}
            onChange={(e) => setResultNotes(e.target.value)}
          />
          {error && (
            <Alert severity="error" sx={{ mt: 2 }}>
              {error}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setDialogOrder(null)}>{t('lab.cancel')}</Button>
          <Button variant="contained" onClick={handleSubmit} disabled={recordResult.isPending || !result.trim()}>
            {t('lab.save')}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
