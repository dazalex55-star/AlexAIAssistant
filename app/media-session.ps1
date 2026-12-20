param([ValidateSet("state","resume","pause","next","previous","toggle","volumeup","volumedown")][string]$Action="state")
$ErrorActionPreference='Stop'
if($Action -in @("volumeup","volumedown","previous","next","toggle")){
 Add-Type @"
using System.Runtime.InteropServices;
public static class AlexMediaKeys {
 [DllImport("user32.dll")] public static extern void keybd_event(byte key, byte scan, uint flags, System.UIntPtr extra);
}
"@
 $key=@{volumeup=175;volumedown=174;previous=177;next=176;toggle=179}[$Action]
 [AlexMediaKeys]::keybd_event([byte]$key,0,0,[UIntPtr]::Zero)
 [AlexMediaKeys]::keybd_event([byte]$key,0,2,[UIntPtr]::Zero)
 @{ok=$true}|ConvertTo-Json -Compress;exit
}
Add-Type -AssemblyName System.Runtime.WindowsRuntime
[Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager,Windows.Media.Control,ContentType=WindowsRuntime] | Out-Null
$asTask=[System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {$_.Name -eq 'AsTask' -and $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'} | Select-Object -First 1
function Await($op,$type){$task=$asTask.MakeGenericMethod($type).Invoke($null,@($op));$task.Wait();$task.Result}
$m=Await ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
$s=$m.GetSessions() | Where-Object {$_.GetPlaybackInfo().PlaybackStatus -eq "Playing"} | Select-Object -First 1
if(!$s){$s=$m.GetCurrentSession()}
if($s -and $Action -ne "state"){
 $op=switch($Action){"resume"{$s.TryPlayAsync()} "pause"{$s.TryPauseAsync()} "next"{$s.TrySkipNextAsync()} "previous"{$s.TrySkipPreviousAsync()} "toggle"{$s.TryTogglePlayPauseAsync()}}
 $ok=Await $op ([bool])
 @{available=$true;ok=$ok;action=$Action}|ConvertTo-Json -Compress;exit
}
if(!$s){@{available=$false}|ConvertTo-Json -Compress;exit}
$p=Await ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties,Windows.Media.Control,ContentType=WindowsRuntime])
$art=$null
try{
 if($p.Thumbnail){
  $stream=Await ($p.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType,Windows.Storage.Streams,ContentType=WindowsRuntime])
  try{
   if($stream.Size -gt 0 -and $stream.Size -le 2097152){
    $reader=[Windows.Storage.Streams.DataReader,Windows.Storage.Streams,ContentType=WindowsRuntime]::new($stream.GetInputStreamAt(0))
    try{$n=Await ($reader.LoadAsync([uint32]$stream.Size)) ([uint32]);$bytes=New-Object byte[] $n;$reader.ReadBytes($bytes);if($stream.ContentType -in @("image/jpeg","image/png","image/webp")){$art="data:"+$stream.ContentType+";base64,"+[Convert]::ToBase64String($bytes)}}finally{$reader.Dispose()}
   }
  }finally{$stream.Dispose()}
 }
}catch{}
$t=$s.GetTimelineProperties()
@{artwork=$art;available=$true;title=$p.Title;artist=$p.Artist;source=$s.SourceAppUserModelId;status=[string]$s.GetPlaybackInfo().PlaybackStatus;position=$t.Position.TotalSeconds;duration=$t.EndTime.TotalSeconds}|ConvertTo-Json -Compress
