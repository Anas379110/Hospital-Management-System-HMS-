// Local component fixture only. No backend or real patient data.
import {useMemo} from 'react';
import {createRoot} from 'react-dom/client';
import {CacheProvider} from '@emotion/react';
import {ThemeProvider,CssBaseline,Container} from '@mui/material';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {useTranslation} from 'react-i18next';
import '../src/i18n/i18n';
import {createAppTheme,createDirectionalCache} from '../src/theme/direction';
import EncounterDelete from '../src/components/EncounterDelete';
import DepartmentSetup from '../src/components/DepartmentSetup';
const client=new QueryClient({defaultOptions:{queries:{retry:false},mutations:{retry:false}}});
function Fixture(){const {i18n}=useTranslation();const dir=i18n.language==='ar'?'rtl':'ltr';document.documentElement.dir=dir;document.documentElement.lang=i18n.language;const cache=useMemo(()=>createDirectionalCache(dir),[dir]);const theme=useMemo(()=>createAppTheme(dir),[dir]);return <CacheProvider value={cache}><ThemeProvider theme={theme}><CssBaseline/><QueryClientProvider client={client}><Container sx={{py:4}}><main><h1>{dir==='rtl'?'اختبار حوار ببيانات وهمية':'Fictional dialog test'}</h1><EncounterDelete userId="fixture-doctor" patientId="fixture-patient" role="doctor" patientName="Fictional Patient" records={[{id:'fixture-encounter',patientId:'fixture-patient',doctorId:'fixture-doctor',diagnosis:'Fictional diagnosis',chiefComplaint:'Fictional complaint',encounterDate:'2026-11-29T08:00:00.000Z',prescriptions:[]}]} onDeleted={()=>{}}/><DepartmentSetup department={{id:'fixture-department',nameAr:'قسم وهمي',nameEn:'Fictional Department',totalBeds:1}} beds={[{id:'fixture-bed',departmentId:'fixture-department',bedNumber:'F-01',status:'available'}]} onDeleted={()=>{}}/></main></Container></QueryClientProvider></ThemeProvider></CacheProvider>};createRoot(document.getElementById('root')!).render(<Fixture/>);
