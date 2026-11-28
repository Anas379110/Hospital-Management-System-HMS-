// Lexical only. Filesystem aliases, junctions and races require separate checks.
import path from 'node:path';
export class PathBoundaryError extends Error {
  constructor(reason) { super(reason); this.name='PathBoundaryError';this.code='HMS_PATH_BOUNDARY';this.reason=reason; }
}
const need=(condition,reason)=>{if(!condition)throw new PathBoundaryError(reason);};
function parsed(value, platform) {
  need(['linux','darwin','win32'].includes(platform),'unsupported-platform');
  const windows=platform==='win32',p=windows?path.win32:path.posix;
  need(typeof value==='string'&&value.length>0&&!value.includes('\0'),'invalid-path');
  need(p.isAbsolute(value),'absolute-path-required');
  if(windows){
    need(/^[A-Za-z]:[\\/]/.test(value),'local-drive-required');
    need(value.length<=259,'long-path-unsupported');
    need(!value.slice(2).includes(':'),'alternate-stream-refused');
    for(const component of value.slice(3).split(/[\\/]/).filter(Boolean)){
      if(component==='.'||component==='..')continue;
      need(!/[ .]$/.test(component),'ambiguous-component');
      need(!/[<>"|?*\x00-\x1f]/.test(component),'invalid-component');
      need(!/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(component),'reserved-device');
      need(!Array.from(component).some(c=>c.codePointAt(0)>127&&c.toUpperCase()!==c.toLowerCase()),'nonascii-case-unsupported');
    }
  }
  return {p,windows,value:p.normalize(value)};
}
export function pathRelation(root,target,platform=process.platform){
  const a=parsed(root,platform),b=parsed(target,platform),fold=s=>a.windows?s.toLowerCase():s;
  const relative=a.p.relative(fold(a.value),fold(b.value));
  const inside=relative!==''&&!a.p.isAbsolute(relative)&&relative!=='..'&&!relative.startsWith('..'+a.p.sep);
  return {same:relative==='',inside,root:b.value===b.p.parse(b.value).root,directory:b.value};
}
export function privateTarget(root,target,platform=process.platform,{forbidRoot=true}={}){
  const relation=pathRelation(root,target,platform);
  need(!relation.same&&!relation.inside,'repository-target-refused');
  need(!forbidRoot||!relation.root,'filesystem-root-refused');
  return relation.directory;
}
export function rootedTarget(root,target,platform=process.platform){
  const relation=pathRelation(root,target,platform);need(relation.inside,'outside-root-refused');return relation.directory;
}
