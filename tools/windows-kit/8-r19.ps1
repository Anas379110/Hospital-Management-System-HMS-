$ErrorActionPreference='Stop'
$ProgressPreference='SilentlyContinue'
Set-StrictMode -Version Latest
if($env:GITHUB_ACTIONS -ne 'true' -or $env:RUNNER_OS -ne 'Windows' -or $env:GITHUB_EVENT_NAME -ne 'pull_request'){throw 'runner-required'}
$event=Get-Content $env:GITHUB_EVENT_PATH -Raw|ConvertFrom-Json
if($event.pull_request.head.repo.full_name -ne $env:GITHUB_REPOSITORY){throw 'same-repository-required'}
$source=(Get-Location).Path
$stage=Join-Path $env:RUNNER_TEMP ('hms-r19-'+$env:GITHUB_RUN_ID)
$kit='C:\hms-r19-'+$env:GITHUB_RUN_ID
$reportPath=Join-Path $stage 'r19-report.json'
$artifact=Join-Path $env:RUNNER_TEMP 'hms-r19-report.json'
$configPath=Join-Path $source 'backend/tsconfig-r19.json'
$rulePrefix='HMS-R19-'+$env:GITHUB_RUN_ID+'-'
$rules=New-Object System.Collections.Generic.List[object]
$runner=@{success=$false;failureStep='identity';tools=@{};rules=@();cleanupTargets=@();signatures=@();config=@{}}
if((Test-Path $stage) -or (Test-Path $kit) -or (Test-Path $artifact) -or (Test-Path $configPath)){throw 'fresh-target-required'}
New-Item $stage -ItemType Directory|Out-Null
. (Join-Path $source 'tools/windows-kit/r19-process.ps1')
$bootstrapNode=(Get-Command node.exe).Source
$npmCli=Join-Path (Split-Path (Get-Command npm.cmd).Source) 'node_modules/npm/bin/npm-cli.js'
# Explicit environment allowlist: no inherited Actions token, npm credentials or user secrets.
$childEnv=@{SystemRoot=$env:SystemRoot;WINDIR=$env:WINDIR;TEMP=$stage;TMP=$stage;USERPROFILE=$stage;PATH=$env:PATH;GITHUB_ACTIONS='true';GITHUB_RUN_ID=$env:GITHUB_RUN_ID;CHECKPOINT_DISABLE='1';PRISMA_HIDE_UPDATE_MESSAGE='1';PRISMA_GENERATE_SKIP_AUTOINSTALL='1'}
$logIndex=0
$clock=[Diagnostics.Stopwatch]::StartNew()
function Invoke-Checked($exe,$arguments,$cwd,$seconds=180){
 $remaining=1920-[int]$clock.Elapsed.TotalSeconds
 if($remaining -lt 1){$runner.childExit=@{step=$runner.failureStep;exitClass='shared-budget-exhausted'};throw 'total-time-budget'}
 $seconds=[Math]::Min($seconds,$remaining)
 $script:logIndex++
 $log=Join-Path $stage ('child-'+$script:logIndex+'.txt')
 $status=[R19Process]::Run($exe,[string[]]$arguments,$cwd,$log,$seconds,$childEnv)
 $runner.childStatus=[int]$status
 if($status -ne 0){$runner.childExit=@{step=$runner.failureStep;exitClass=if($status -eq 208){'child-nonzero'}elseif($status -eq 206){'wait-timeout-or-failed'}else{'process-control-failed'}};throw 'owned-child-failed'}
 return $log
}
function Capture($exe,$arguments){$log=Invoke-Checked $exe $arguments $source 30;return (Get-Content $log -Raw).Trim()}

function Hash-String($value){$sha=[Security.Cryptography.SHA256]::Create();try{return ([BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($value)))).Replace('-','').ToLowerInvariant()}finally{$sha.Dispose()}}
function Block-Binary($binary,$suffix){
 if(-not(Test-Path -LiteralPath $binary -PathType Leaf)){throw 'block-binary-missing'}
 $name=$rulePrefix+$suffix
 $record=@{id=$suffix;programPathSha256=(Hash-String ([IO.Path]::GetFullPath($binary)));binarySha256=(Get-FileHash $binary -Algorithm SHA256).Hash.ToLowerInvariant();verified=$false;removed=$false}
 New-NetFirewallRule -Name $name -DisplayName $name -Direction Outbound -Action Block -Program $binary -Enabled True -Profile Any|Out-Null
 $rules.Add($record)
 $rule=Get-NetFirewallRule -Name $name
 $filters=@($rule|Get-NetFirewallApplicationFilter)
 if($rule.Enabled -ne 'True' -or $rule.Action -ne 'Block' -or $rule.Direction -ne 'Outbound' -or $filters.Count -ne 1 -or -not [string]::Equals([IO.Path]::GetFullPath($filters[0].Program),[IO.Path]::GetFullPath($binary),[StringComparison]::OrdinalIgnoreCase)){throw 'block-rule-verification'}
 if((Get-FileHash $binary -Algorithm SHA256).Hash.ToLowerInvariant() -ne $record.binarySha256){throw 'block-binary-changed'}
 $record.verified=$true
}
try{
 # Identity and tool captures use the same owned child runner.
 $runner.failureStep='identity'
 $mergeTree=Capture (Get-Command git.exe).Source @('rev-parse','HEAD^{tree}')
 $runner.mergeTree=$mergeTree
 $runner.headTree='head-tree-unavailable'
 $headSha=[string]$event.pull_request.head.sha
 if($headSha -notmatch '^[a-f0-9]{40}$'){throw 'head-sha-invalid'}
 try{$runner.headTree=Capture (Get-Command git.exe).Source @('rev-parse',($headSha+'^{tree}'))}catch{}
 $runner.sourceIdentity=if($runner.headTree -eq 'head-tree-unavailable'){'head-tree-unavailable'}elseif($mergeTree -eq $runner.headTree){'merge-equals-head'}else{'merge-head-tree-mismatch'}
 if($runner.sourceIdentity -ne 'merge-equals-head'){$runner.failureStep='identity';throw 'source-identity-failed'}
 $childEnv.R19_SOURCE_TREE=$mergeTree
 $runner.tools.node=Capture $bootstrapNode @('--version')
 $runner.tools.npm=Capture $bootstrapNode @($npmCli,'--version')
 $runner.tools.git=Capture (Get-Command git.exe).Source @('--version')
 $runner.tools.powershell=$PSVersionTable.PSVersion.ToString()
 $runner.failureStep='download'
 $null=Invoke-Checked $bootstrapNode @('tools/windows-kit/r19-download-entry.mjs',$source,$stage) $source 600
 $runner.failureStep='materialize'
 $null=Invoke-Checked $bootstrapNode @('tools/windows-kit/r19-main.mjs','materialize',$stage,$kit,$source) $source 180
 $node=Join-Path $stage 'materialized/runtime/node.exe'
 $childEnv.PRISMA_SCHEMA_ENGINE_BINARY=Join-Path $stage 'schema-engine.exe'
 $childEnv.PRISMA_QUERY_ENGINE_LIBRARY=Join-Path $stage 'query_engine.dll.node'
 $runner.failureStep='npm'
 foreach($subdir in @('backend','frontend')){$null=Invoke-Checked $node @($npmCli,'ci','--ignore-scripts','--no-fund','--no-audit') (Join-Path $source $subdir) 600}
 $runner.installedPrisma=Capture $node @('tools/windows-kit/r19-inputs.mjs',$source,$stage)
 $childEnv.PATH=(Split-Path $node)+';'+$env:PATH
 $childEnv.VITE_PUBLIC_DEMO='true'
 $runner.failureStep='build'
 $null=Invoke-Checked $node @($npmCli,'run','build') (Join-Path $source 'frontend') 300
 $runner.failureStep='generate'
 Block-Binary $node 'generate-node'
 Block-Binary (Join-Path $stage 'schema-engine.exe') 'generate-schema'
 Block-Binary (Join-Path $stage 'query_engine.dll.node') 'generate-query'
 $null=Invoke-Checked $node @('node_modules/prisma/build/index.js','generate','--schema','prisma/schema.prisma') (Join-Path $source 'backend') 180
 $runner.failureStep='build'
 $cfgPath=Join-Path $source 'backend/tsconfig.json'
 $runner.config.originalSha256=(Get-FileHash $cfgPath -Algorithm SHA256).Hash.ToLowerInvariant()
 $cfg=Get-Content $cfgPath -Raw|ConvertFrom-Json
 $cfg.compilerOptions|Add-Member -NotePropertyName rootDir -NotePropertyValue '.'
 $cfg|ConvertTo-Json -Depth 20|Set-Content $configPath -Encoding UTF8
 $runner.config.adaptedSha256=(Get-FileHash $configPath -Algorithm SHA256).Hash.ToLowerInvariant()
 $null=Invoke-Checked $node @('tools/windows-kit/r19-inputs.mjs',$source,$stage,'config') $source 30
 $null=Invoke-Checked $node @('node_modules/@nestjs/cli/bin/nest.js','build','--path','tsconfig-r19.json') (Join-Path $source 'backend') 300
 $runner.failureStep='assemble'
 $null=Invoke-Checked $node @('tools/windows-kit/r19-main.mjs','assemble',$stage,$kit,$source) $source 180
 $kitNode=Join-Path $kit 'runtime/node.exe'
 $runner.failureStep='load'
 Block-Binary $kitNode 'load-node'
 Block-Binary (Join-Path $kit 'provisioning/engines/schema-engine.exe') 'load-schema'
 Block-Binary (Join-Path $kit 'provisioning/engines/query_engine.dll.node') 'load-query'
 foreach($name in @('postgres','initdb','pg_ctl')){Block-Binary (Join-Path $kit ('runtime/pg/bin/'+$name+'.exe')) ('load-'+$name)}
 $null=Invoke-Checked $kitNode @((Join-Path $source 'tools/windows-kit/r19-main.mjs'),'load',$stage,$kit,$source) $source 420
 $runner.failureStep='signature'
 foreach($name in @('runtime/node.exe','runtime/pg/bin/postgres.exe')){
  $signature=Get-AuthenticodeSignature -FilePath (Join-Path $kit $name)
  $thumbHash=$null;if($null -ne $signature.SignerCertificate){$thumbHash=Hash-String $signature.SignerCertificate.Thumbprint}
  $status=[string]$signature.Status
  if($status -notin @('Valid','NotSigned','HashMismatch','NotTrusted','UnknownError','NotSupportedFileFormat','Incompatible')){$status='Other'}
  $runner.signatures+=@{binary=if($name -eq 'runtime/node.exe'){'node'}else{'postgres'};status=$status;signerThumbprintSha256=$thumbHash}
 }
 $null=Invoke-Checked (Get-Command git.exe).Source @('diff','--exit-code','--no-ext-diff','HEAD','--','.') $source 30
 $runner.trackedSourceUnchanged=$true
 $runner.success=$true;$runner.failureStep='none'
}catch{# No raw exception, command output or environment is printed.
}finally{
 $runner.downloadDiagnosticState='no-diagnostic'
 $diagnosticPath=Join-Path $stage 'r19-download-diagnostic.json'
 try{if(Test-Path -LiteralPath $diagnosticPath){$info=Get-Item -LiteralPath $diagnosticPath;if($info.PSIsContainer -or $info.Length -gt 8192){$runner.downloadDiagnosticState='diagnostic-unreadable'}else{$runner.downloadDiagnosticText=[IO.File]::ReadAllText($diagnosticPath);$runner.downloadDiagnosticState='present'}}}catch{$runner.downloadDiagnosticState='diagnostic-unreadable'}
 $raw=@{};try{if(Test-Path $reportPath){$raw=Get-Content $reportPath -Raw|ConvertFrom-Json}}catch{$runner.success=$false}
 foreach($record in $rules){try{Remove-NetFirewallRule -Name ($rulePrefix+$record.id);$record.removed= -not [bool](Get-NetFirewallRule -Name ($rulePrefix+$record.id) -ErrorAction SilentlyContinue)}catch{$record.removed=$false}}
 $runner.rules=@($rules.ToArray())
 foreach($pair in @(@('kit',$kit),@('stage',$stage),@('transient-config',$configPath))){
  $state='absent'
  try{if(Test-Path -LiteralPath $pair[1]){Remove-Item -LiteralPath $pair[1] -Recurse -Force;$state='removed'};if(Test-Path -LiteralPath $pair[1]){$state='failed'}}catch{$state='failed'}
  $runner.cleanupTargets+=@{target=$pair[0];status=$state}
 }
 if(@($runner.cleanupTargets|Where-Object {$_.status -eq 'failed'}).Count -gt 0 -or @($rules|Where-Object {-not $_.removed}).Count -gt 0){$runner.failureStep='cleanup';$runner.success=$false}
 # Projection input stays in an owned private stage. Artifact path receives only the
 # projected JSON. Never upload an unprojected intermediate if finalizer is killed.
 $projection=Join-Path $env:RUNNER_TEMP ('hms-r19-projection-'+$env:GITHUB_RUN_ID)
 if(Test-Path $projection){throw 'fresh-projection-required'}
 New-Item $projection -ItemType Directory|Out-Null
 $candidate=Join-Path $projection 'input.json'
 @{raw=$raw;runner=$runner}|ConvertTo-Json -Depth 60|Set-Content $candidate -Encoding UTF8
 $childEnv.TEMP=$projection;$childEnv.TMP=$projection;$childEnv.USERPROFILE=$projection
 $finalLog=Join-Path $projection 'final.txt'
 $status=1
 try{$status=[R19Process]::Run($bootstrapNode,@((Join-Path $source 'tools/windows-kit/r19-report.mjs'),$candidate,$artifact),$source,$finalLog,30,$childEnv)}catch{$status=1}
 $projectionClean=$true
 try{Remove-Item -LiteralPath $projection -Recurse -Force;if(Test-Path $projection){$projectionClean=$false}}catch{$projectionClean=$false}
 if($status -ne 0 -or -not $projectionClean){@{format=2;complete=$false;secretScan=$true;failureStep='report';distribution='blocked'}|ConvertTo-Json|Set-Content $artifact -Encoding UTF8}

}
$final=Get-Content $artifact -Raw|ConvertFrom-Json
if(-not $final.complete){throw 'r19-incomplete-typed-evidence-only'}
