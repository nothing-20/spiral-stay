#!/usr/bin/env bash
# Spiral Stay — Repeatable Backup Helper Script (Non-Destructive)
# Usage: PROJECT_ID="your-project-id" BACKUP_BUCKET="gs://your-dr-bucket" ./scripts/backup-ops.sh

set -euo pipefail

: "${PROJECT_ID:?Set PROJECT_ID to your target Firebase/GCP project ID}"
: "${BACKUP_BUCKET:?Set BACKUP_BUCKET (e.g. gs://spiral-stay-dr-backups)}"

STAMP="$(date -u +%Y%m%d-%H%M%SZ)"
FIRESTORE_DEST="${BACKUP_BUCKET}/firestore/${STAMP}"
STORAGE_SRC="gs://${PROJECT_ID}.firebasestorage.app"
STORAGE_DEST="${BACKUP_BUCKET}/storage/latest"

echo "[1/3] Exporting Firestore database (${FIRESTORE_DATABASE_ID:-default}) to ${FIRESTORE_DEST}..."
gcloud firestore export "${FIRESTORE_DEST}" --database="${FIRESTORE_DATABASE_ID:-default}" --project="${PROJECT_ID}"

echo "[2/3] Syncing Firebase Storage documents to ${STORAGE_DEST}..."
gcloud storage rsync -r "${STORAGE_SRC}" "${STORAGE_DEST}" --project="${PROJECT_ID}"

echo "[3/3] Backing up Firestore indexes & rules manifest checksums..."
mkdir -p ".dr-manifests/${STAMP}"
cp firebase.json firestore.rules firestore.indexes.json storage.rules ".dr-manifests/${STAMP}/"

echo "Backup finished successfully for ${PROJECT_ID} (${STAMP})."
