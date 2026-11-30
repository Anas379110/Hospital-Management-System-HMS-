import { Alert, Button, Stack, Typography } from '@mui/material';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiClient } from '../api/client';
import { useAuth } from '../hooks/useAuth';
import { canOfferSampleData, sampleOutcome, type SampleOutcome } from './demoSampleData';

export default function DemoSampleData() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<SampleOutcome | 'failed' | null>(null);
  if (!canOfferSampleData(localStorage.getItem('hms_demo') === 'true', user?.role)) return null;
  async function load() {
    setBusy(true);
    try {
      const { data } = await apiClient.post('/demo/sample-data', {});
      setOutcome(sampleOutcome(data));
      await queryClient.invalidateQueries();
    } catch { setOutcome('failed'); } finally { setBusy(false); }
  }
  return (
    <Alert severity="info" sx={{ mb: 2 }} icon={false}>
      <Stack gap={1}>
        <Typography fontWeight={650}>{t('demo.sample.title')}</Typography>
        <Typography>{t('demo.sample.body')}</Typography>
        <div><Button variant="contained" disabled={busy} onClick={() => void load()} sx={{ textTransform: 'none', minHeight: 44 }}>{t('demo.sample.button')}</Button></div>
        {outcome === 'loaded' && <Alert severity="success" role="status">{t('demo.sample.loaded')}</Alert>}
        {outcome === 'already' && <Alert severity="success" role="status">{t('demo.sample.already')}</Alert>}
        {(outcome === 'invalid' || outcome === 'failed') && <Alert severity="warning" role="alert">{t('demo.sample.failed')}</Alert>}
      </Stack>
    </Alert>
  );
}
