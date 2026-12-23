# Spiral Stay — Backup & Disaster Recovery Runbook

---

## 1. Protected Data Layers & Scope

| Data Layer | Backup Mechanism | Frequency Recommendation | Retention |
| :--- | :--- | :--- | :--- |
| **Cloud Firestore (Multi-Tenant Operational & Financial DB)** | Google Cloud managed export (`gcloud firestore export`) to regional/dual-region GCS bucket | Automated **daily** (`03:00 IST`) + pre-deployment manual snapshot | 35 days daily + 12 monthly snapshots |
| **Firebase Storage (Resident KYC PDFs, Transfer Proofs, Expense Bills)** | Cloud Storage **Object Versioning** + bucket replication / `gcloud storage rsync` to coldline archive bucket | Continuous Object Versioning + weekly sync | Minimum 90 days noncurrent version retention |
| **In-App Hostel JSON Snapshot (`backupService.ts`)** | Owner-triggered JSON export (`SystemSettings -> Cloud & Data Recovery`), capturing all `hostels/{hostelId}` subcollections + singletons (`settings`, `paymentSettings`, `lateFeePolicy`, `roleMatrix`) + Storage asset manifest | Weekly or pre-migration | Stored offline by Owner in encrypted vault |
| **Cloud Functions Code & Configuration** | Git tag/release on `main` + `firebase.json`, `firestore.rules`, `firestore.indexes.json`, `storage.rules` | Every production release | Indefinite (Git history) |
| **Gateway & Notification Secrets** | Google Cloud Secret Manager (`firebase functions:secrets:access`) + Owner password-manager vault | On creation & key rotation | Encrypted secret versions |

---

## 2. Repeatable Backup Commands

A ready-to-run shell template is available at [`scripts/backup-ops.sh`](../scripts/backup-ops.sh).

### Managed Firestore & Storage Snapshot (Requires `gcloud` + Blaze Billing)
```bash
# Set target single Firebase project (`hostel-os1`) & dedicated backup bucket
export PROJECT_ID="hostel-os1"
export BACKUP_BUCKET="gs://hostel-os1-dr-backups"
export STAMP=$(date -u +"%Y%m%d-%H%M%SZ")

# 1. Export Firestore database ("default") (non-blocking)
gcloud firestore export "${BACKUP_BUCKET}/firestore/${STAMP}" --database="default" --project="${PROJECT_ID}" --async

# 2. Mirror Firebase Storage files safely (additive / preserves files)
gcloud storage rsync -r "gs://${PROJECT_ID}.firebasestorage.app" "${BACKUP_BUCKET}/storage/latest"
```

---

## 3. Recovery Procedures (Do NOT Execute Destructive Restores Without Owner Authorization)

### Scenario A: Accidental Tenant Record Corruption / Bad Bulk Edit
1. **Do NOT overwrite live data blindly.** Verify the exact `hostelId` and corruption timestamp from `auditLogs`.
2. In **System Settings -> Cloud & Data Recovery -> Restore JSON Backup**:
   - Validate that `bundle.hostelId === targetHostelId` (`backupService.validateBackup`). Cross-tenant restores are rejected by default.
   - Note that `backupService` automatically records a pre-restore rollback snapshot (`hostelos_pre_restore_snapshot`) and tracks progress in `hostelos_restore_checkpoint_{hostelId}`.
   - Append-only financial collections (`transactions`, `payments`, `refunds`, `bankTransfers`, `lateFeeCharges`, `walletTransactions`, `payrollRecords`, `assetMovements`, `roomOccupancyHistory`, `auditLogs`) skip any document ID already present in Firestore so immutable financial truth is never overwritten.

### Scenario B: Database-Wide Recovery (`gcloud firestore import`)
1. Because Spiral Stay operates on a single Firebase project (`hostel-os1`) without a cloud staging project, **freeze app writes first** (`maintenanceMode: true` or Hosting maintenance page) and take a fresh safety export (`./scripts/backup-ops.sh`) before attempting any database import.
2. Validate backup restore logic locally via **Firebase Emulator Suite** (`npm run test:emulators` Section `7G`) or inspect exported metadata offline before running an import on `hostel-os1`:
   ```bash
   gcloud firestore import "gs://hostel-os1-dr-backups/firestore/<TIMESTAMP>" --database="default" --project="hostel-os1"
   ```
3. Re-deploy authoritative rules and composite indexes immediately after import:
   ```bash
   firebase deploy --only firestore:rules,firestore:indexes,storage --project="hostel-os1"
   ```

### Scenario C: Compromised Secret / Key Rotation
1. Rotate the leaked secret immediately in Razorpay/Cashfree/Messaging provider dashboard.
2. Update Firebase Secret Manager without downtime:
   ```bash
   firebase functions:secrets:set RAZORPAY_WEBHOOK_SECRET --project hostel-os1
   firebase deploy --only functions --project hostel-os1
   ```

---

## 4. Disaster Recovery Verification Checklist
- [ ] Latest `gcloud firestore export` status shows `SUCCEEDED` for `hostel-os1`.
- [ ] Storage bucket (`hostel-os1`) has **Object Versioning** enabled (`gcloud storage buckets describe ...`).
- [ ] Quarterly dry-run restore verification executed against **Firebase Emulator Suite** (`npm run test:emulators` verifies Section `7G` restore idempotency & duplicate skip).
- [ ] `walletTransactions` sum matches `walletService.getReconciledBalance(studentId)` after restore.
- [ ] `invoices` balances reconcile against cleared `transactions` & `payments`.
