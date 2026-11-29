import { describe, expect, it } from 'vitest';
import { validSearchPage } from './patientSearchPage';
const item={id:'custom-id',mrn:'F-1',fullName:'Fictional',phone:'0'};
describe('patient search page wire guard',()=>{
 it('accepts exact page/end variants',()=>{expect(validSearchPage({items:[],hasMore:false,nextCursor:null})).toBe(true);expect(validSearchPage({items:Array(20).fill(item),hasMore:true,nextCursor:'abc_12-X'})).toBe(true)});
 it.each([null,{},[],{items:[],hasMore:true,nextCursor:'x'},{items:[],hasMore:false,nextCursor:'x'},{items:Array(21).fill(item),hasMore:false,nextCursor:null},{items:[{}],hasMore:false,nextCursor:null},{items:[],hasMore:false,nextCursor:null,extra:true}])('rejects malformed page',value=>expect(validSearchPage(value)).toBe(false));
});
