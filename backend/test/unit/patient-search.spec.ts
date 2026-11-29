import { decodePatientCursor, encodePatientCursor, parsePatientSearch, patientSearchBinding, patientSearchWhere } from '../../src/modules/patients/patient-search';
import { PatientsService } from '../../src/modules/patients/patients.service';
import { BadRequestException, ConflictException } from '@nestjs/common';
const raw = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
describe('bounded patient search', () => {
  it.each(['a', 'ب', '1', ' x ', 'x'.repeat(80)])('accepts canonical query %s', search => expect(parsePatientSearch({ search }).search).toBe(search.trim()));
  it.each([undefined, '', ' ', [], {}, 'x'.repeat(81), '\0', '\ud800'])('rejects invalid query', search => expect(() => parsePatientSearch({ search })).toThrow(BadRequestException));
  it('rejects unknown keys and non-scalar cursor', () => { expect(() => parsePatientSearch({ search: 'x', page: '2' })).toThrow(); expect(() => parsePatientSearch({ search: 'x', cursor: [] })).toThrow(); });
  it.each(['fixture-patient', 'MiXeD-ID', 'مريض-١', '\u0001'.repeat(1024), 'é'.repeat(512)])('round trips supported text id', id => { const cursor = encodePatientCursor(id, 'Ab', 'workspace'); expect(cursor.length).toBeLessThanOrEqual(9216); expect(decodePatientCursor(cursor, 'Ab', 'workspace')).toBe(id); });
  it.each(['', 'x'.repeat(1025), '\ud800', '\0'])('rejects unsupported output boundary', id => expect(() => encodePatientCursor(id, 'x')).toThrow(ConflictException));
  it('binds exact case/query/current scope without granting permission', () => { const c = encodePatientCursor('id', 'A', 'w'); expect(() => decodePatientCursor(c, 'a', 'w')).toThrow(); expect(() => decodePatientCursor(c, 'A', 'other')).toThrow(); expect(() => decodePatientCursor(c, 'A')).toThrow(); expect(patientSearchBinding('A')).not.toBe(patientSearchBinding('a')); });
  it('rejects malformed/noncanonical/extra/duplicate/version/type/size cursors', () => {
    const b = patientSearchBinding('x');
    const cases = ['', '!', 'a'.repeat(9217), raw({ v: 2, after: 'id', b }), raw({ v: 1, after: 1, b }), raw({ v: 1, after: 'id', b, extra: true }), raw({ after: 'id', v: 1, b }), Buffer.from('{"v":1,"v":1,"after":"id","b":"'+b+'"}').toString('base64url'), encodePatientCursor('id','x')+'='];
    for (const c of cases) expect(() => decodePatientCursor(c, 'x')).toThrow(BadRequestException);
  });
  it('preserves legacy matching predicate', () => expect(patientSearchWhere(' A ')).toEqual({ OR: [{ fullName: { contains: ' A ', mode: 'insensitive' } }, { mrn: { contains: ' A ', mode: 'insensitive' } }, { phone: { contains: ' A ' } }] }));
  it('validates only encoded boundary, not other visible ids', async () => { const rows = Array.from({length:21},(_,i)=>({id:i===0?'x'.repeat(1025):'id-'+i})); const findMany=jest.fn().mockResolvedValue(rows); const service=new PatientsService({patient:{findMany}} as never); const page=await service.searchPage('x','gone','workspace'); expect(page.items).toHaveLength(20);expect(page.hasMore).toBe(true);expect(decodePatientCursor(page.nextCursor,'x','workspace')).toBe('id-19');expect(findMany).toHaveBeenCalledWith({where:{AND:[patientSearchWhere('x'),{id:{gt:'gone'}}]},orderBy:{id:'asc'},take:21});rows[19].id='x'.repeat(1025);await expect(service.searchPage('x')).rejects.toThrow(ConflictException);findMany.mockResolvedValue(rows.slice(0,20));await expect(service.searchPage('x')).resolves.toMatchObject({hasMore:false,nextCursor:null}); });
});
