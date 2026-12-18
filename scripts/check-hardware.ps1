Write-Host "=== Audit materiel Windows 11 pour AI Image Studio ===" -ForegroundColor Cyan

$os = Get-CimInstance Win32_OperatingSystem
$ramGb = [math]::Round($os.TotalVisibleMemorySize / 1MB, 1)
$freeRamGb = [math]::Round($os.FreePhysicalMemory / 1MB, 1)
Write-Host "Systeme : $($os.Caption) | RAM totale : $ramGb Go (disponible : $freeRamGb Go)"

$disk = Get-PSDrive -Name C
$freeDiskGb = [math]::Round($disk.Free / 1GB, 1)
Write-Host "Espace libre sur C: : $freeDiskGb Go"

Write-Host "`nCartes graphiques detectees :" -ForegroundColor Yellow
Get-CimInstance Win32_VideoController | ForEach-Object {
  $vramGb = if ($_.AdapterRAM) { [math]::Round($_.AdapterRAM / 1GB, 2) } else { 0 }
  Write-Host " - $($_.Name) (Pilote: $($_.DriverVersion), RAM video reportee: $vramGb Go)"
}

if (Get-Command nvidia-smi -ErrorAction SilentlyContinue) {
  Write-Host "`nDetails NVIDIA (nvidia-smi) :" -ForegroundColor Green
  nvidia-smi --query-gpu=name,memory.total,memory.free,driver_version --format=csv,noheader
} else {
  Write-Host "`n[INFO] nvidia-smi introuvable. Sans GPU NVIDIA CUDA, ComfyUI tournera en mode CPU (tres lent) ou necessitera DirectML / machine distante." -ForegroundColor DarkYellow
}
