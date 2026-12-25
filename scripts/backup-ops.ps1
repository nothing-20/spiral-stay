<#
.SYNOPSIS
Non-destructive Firebase Firestore ('default') & Storage backup + manifest checksum script for hostel-os1.
Requires Google Cloud CLI (`gcloud`) authenticated with backup permissions.
#>
param(
  [string]$ProjectId = "hostel-os1",
  [string]$DatabaseId = "default",
  [string]$BackupBucket = "gs://hostel-os1-dr-backups"
)

$ErrorActionPreference = "Stop"

if (-not (Get-Command gcloud -ErrorAction SilentlyContinue)) {
  Write-Error "Google Cloud CLI (gcloud) is required to run managed Firestore & Storage exports."
  exit 1
}

$stamp = (Get-Date).ToUniversalTime().ToString("yyyyMMdd-HHmmssZ")
$firestoreDest = "$BackupBucket/firestore/$stamp"
$storageSrc = "gs://$ProjectId.firebasestorage.app"
$storageDest = "$BackupBucket/storage/latest"
$manifestDir = ".dr-manifests/$stamp"

Write-Host "[1/4] Exporting Firestore database '$DatabaseId' to $firestoreDest..."
gcloud firestore export $firestoreDest --database=$DatabaseId --project=$ProjectId
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "[2/4] Syncing Firebase Storage ($storageSrc) to $storageDest..."
gcloud storage rsync -r $storageSrc $storageDest --project=$ProjectId
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "[3/4] Writing security rules & index manifest snapshot to $manifestDir..."
New-Item -ItemType Directory -Force -Path $manifestDir | Out-Null
Copy-Item firebase.json, firestore.rules, firestore.indexes.json, storage.rules -Destination $manifestDir
Get-FileHash "$manifestDir/*" -Algorithm SHA256 | Export-Csv -NoTypeInformation "$manifestDir/manifest-sha256.csv"

Write-Host "[4/4] Verifying backup destination artifact..."
gcloud storage ls "$firestoreDest/" --project=$ProjectId | Out-Null
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "Backup verified cleanly for $ProjectId / '$DatabaseId' ($stamp)."
