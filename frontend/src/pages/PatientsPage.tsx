import { useState } from 'react';
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { useTranslation } from 'react-i18next';
import { Link as RouterLink } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { usePatientSearchPage } from '../hooks/usePatientSearchPage';

export default function PatientsPage() {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const { user } = useAuth();
  const result = usePatientSearchPage(search, JSON.stringify(user));
  const patients = result.page?.items;
  const isLoading = result.loading, isError = result.error;
  const canRegister = user?.role === 'admin' || user?.role === 'receptionist';

  return (
    <Box sx={{ p: { xs: 2, sm: 4 } }}>
      <Box display="flex" justifyContent="space-between" alignItems="center" mb={3}>
        <Typography variant="h5" component="h1" fontWeight={700}>
          {t('patients.title')}
        </Typography>
        {canRegister && <Button component={RouterLink} to="/patients/new" variant="contained" sx={{ minHeight: 44 }}>
          {t('nav.newPatient')}
        </Button>}
      </Box>

      <TextField
        fullWidth
        label={t('patients.searchLabel')}
        placeholder={t('patients.search')}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        sx={{ mb: 3 }}
      />

      {search.trim().length < 1 && <Alert severity="info" icon={false}>{t('patients.startSearch')}</Alert>}
      {search.trim().length > 80 && <Alert severity="warning">{t('patients.searchTooLong')}</Alert>}
      {isError && <Alert severity="error" action={!result.boundaryError && <Button onClick={result.retry}>{t('patients.retry')}</Button>}>{t(result.boundaryError ? 'patients.continuationUnavailable' : 'errors.generic')}</Alert>}
      {result.priorPage && <Alert severity="info">{t('patients.priorPage')}</Alert>}

      {isLoading && (
        <Box display="flex" justifyContent="center" py={4}>
          <CircularProgress />
        </Box>
      )}

      {!isLoading && patients && patients.length === 0 && search.trim().length >= 1 && (
        <Typography color="text.secondary" textAlign="center" py={4}>
          {t('patients.noResults')}
        </Typography>
      )}

      {patients && patients.length > 0 && (
        <TableContainer component={Paper}>
          <Table sx={{ tableLayout: { xs: 'fixed', sm: 'auto' }, '& .MuiTableCell-root': { px: { xs: 1, sm: 2 }, overflowWrap: 'anywhere' }, '& .MuiButton-root': { minWidth: 0, px: { xs: 0.5, sm: 1 }, overflowWrap: 'anywhere' } }}>
            <TableHead>
              <TableRow>
                <TableCell>{t('patients.mrn')}</TableCell>
                <TableCell>{t('patients.fullName')}</TableCell>
                <TableCell>{t('patients.phone')}</TableCell>
                {canRegister && <TableCell>{t('patientEdit.actions')}</TableCell>}
              </TableRow>
            </TableHead>
            <TableBody>
              {patients.map((p) => (
                <TableRow key={p.id} hover>
                  <TableCell><Button component={RouterLink} to={`/patients/$${p.id}`}>{p.mrn}</Button></TableCell>
                  <TableCell><RouterLink to={`/patients/$${p.id}`} style={{ color: 'inherit' }}>{p.fullName}</RouterLink></TableCell>
                  <TableCell>{p.phone}</TableCell>
                  {canRegister && <TableCell><Button component={RouterLink} to={`/patients/$${p.id}/edit`} onClick={event => event.stopPropagation()}>{t('patientEdit.edit')}</Button></TableCell>}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
      {result.page && <Box component="nav" aria-label={t('patients.searchPages')} display="flex" flexWrap="wrap" alignItems="center" gap={1} mt={2}>
        <Button disabled={!result.canPrevious} onClick={result.previous}>{t('patients.previousPage')}</Button>
        <Typography role="status">{t('patients.currentPage', { page: result.pageNumber })} {t(result.page.hasMore ? 'patients.moreResults' : 'patients.searchEnd')}</Typography>
        <Button disabled={!result.canNext} onClick={result.next}>{t('patients.nextPage')}</Button>
        <Button disabled={isLoading} onClick={result.refresh}>{t('patients.refreshSearch')}</Button>
        <Typography variant="body2" color="text.secondary">{t('patients.liveSearch')}</Typography>
      </Box>}
    </Box>
  );
}

