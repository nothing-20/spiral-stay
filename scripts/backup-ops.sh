#!/usr/bin/env bash
# Spiral Stay — Repeatable Backup Helper Script (Non-Destructive)
# Usage: PROJECT_ID="hostel-os1" BACKUP_BUCKET="gs://hostel-os1-dr-backups" ./scripts/backup-ops.sh

set -euo pipefail

: "${PROJECT_ID:?Set PROJECT_ID to your target Firebase/GCP project ID}"
: "${BACKUP_BUCKET:?Set BACKUP_BUCKET (e.g. gs://hostel-os1-dr-backups)}"

if ! command -v gcloud >/dev/null 2>&1; then
  echo "ERROR: Google Cloud CLI (gcloud) is required for managed Firestore & Storage exports." >&2
  exit 1
fi

DATABASE_ID="${FIRESTORE_DATABASE_ID:-default}"
STAMP="$(date -u +%Y%m%d-%H%M%SZ)"
FIRESTORE_DEST="${BACKUP_BUCKET}/firestore/${STAMP}"
STORAGE_SRC="gs://${PROJECT_ID}.firebasestorage.app"
STORAGE_DEST="${BACKUP_BUCKET}/storage/latest"
MANIFEST_DIR=".dr-manifests/${STAMP}"

echo "[1/4] Exporting Firestore database (${DATABASE_ID}) to ${FIRESTORE_DEST}..."
gcloud firestore export "${FIRESTORE_DEST}" --database="${DATABASE_ID}" --project="${PROJECT_ID}"

echo "[2/4] Syncing Firebase Storage documents (${STORAGE_SRC}) to ${STORAGE_DEST}..."
gcloud storage rsync -r "${STORAGE_SRC}" "${STORAGE_DEST}" --project="${PROJECT_ID}"

echo "[3/4] Archiving rules & index manifests into ${MANIFEST_DIR}..."
mkdir -p "${MANIFEST_DIR}"
cp firebase.json firestore.rules firestore.indexes.json storage.rules "${MANIFEST_DIR}/"
if command -v sha256sum >/dev/null 2>&1; then
  (cd "${MANIFEST_DIR}" && sha256sum firebase.json firestore.rules firestore.indexes.json storage.rules > manifest.sha256)
fi

echo "[4/4] Verifying backup destination artifact presence..."
gcloud storage ls "${FIRESTORE_DEST}/" --project="${PROJECT_ID}" >/dev/null

echo "Backup finished and verified for ${PROJECT_ID} / database '${DATABASE_ID}' (${STAMP})."
