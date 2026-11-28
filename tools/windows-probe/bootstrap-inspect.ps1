param([ValidateSet('pre','running','post')][string]$Mode,[int]$ChildId=0)
$ErrorActionPreference='Stop'
Set-StrictMode -Version Latest
$port=55775
$listeners=@(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object {$_.LocalPort -eq $port})
if ($Mode -eq 'pre') { @{portFree=($listeners.Count -eq 0)} | ConvertTo-Json -Compress; exit }
$processes=@(Get-CimInstance Win32_Process)
$children=@($processes | Where-Object {$_.ParentProcessId -eq $ChildId})
$owned=@(Get-NetTCPConnection -State Listen -ErrorAction Stop | Where-Object {$_.OwningProcess -eq $ChildId})
if ($Mode -eq 'running') {
  @{pidOwnsPort=($listeners.Count -eq 1 -and $listeners[0].OwningProcess -eq $ChildId);loopbackOnly=($owned.Count -eq 1 -and $owned[0].LocalAddress -eq '127.0.0.1' -and $owned[0].LocalPort -eq $port);noDescendants=($children.Count -eq 0)} | ConvertTo-Json -Compress
} else {
  @{portClosed=($listeners.Count -eq 0);processGone=(@($processes | Where-Object {$_.ProcessId -eq $ChildId}).Count -eq 0);noDescendants=($children.Count -eq 0)} | ConvertTo-Json -Compress
}
