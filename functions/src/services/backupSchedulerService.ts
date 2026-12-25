import type { FirestoreLike } from "./firestoreTypes";

export interface FirestoreExportRequest {
  projectId: string;
  databaseId: string;
  outputUriPrefix: string;
}

export interface FirestoreExportOperationResult {
  operationName: string;
  done?: boolean;
  errorMessage?: string;
}

export interface BackupExecutor {
  startFirestoreExport(req: FirestoreExportRequest): Promise<FirestoreExportOperationResult>;
  getOperationStatus(operationName: string): Promise<FirestoreExportOperationResult>;
}

export interface ScheduledBackupSummary {
  backupRunId: string;
  status: "Requested" | "Failed";
  outputUriPrefix: string;
  operationName?: string;
  error?: string;
}

export async function runScheduledFirestoreExport(
  db: FirestoreLike,
  executor: BackupExecutor,
  params: {
    projectId: string;
    databaseId: string;
    backupBucket: string;
    now?: Date;
  }
): Promise<ScheduledBackupSummary> {
  const now = params.now || new Date();
  const dateStamp = now.toISOString().replace(/[:.]/g, "-");
  const bucketNormalized = params.backupBucket.replace(/^gs:\/\//, "").replace(/\/+$/, "");
  const outputUriPrefix = `gs://${bucketNormalized}/firestore/${dateStamp}`;
  const backupRunId = `BKP-${dateStamp}`;

  try {
    const op = await executor.startFirestoreExport({
      projectId: params.projectId,
      databaseId: params.databaseId,
      outputUriPrefix,
    });

    await db.setDoc(db.doc(`platformBackupLogs/${backupRunId}`), {
      id: backupRunId,
      projectId: params.projectId,
      databaseId: params.databaseId,
      outputUriPrefix,
      operationName: op.operationName,
      status: op.done ? "Succeeded" : "Requested",
      requestedAt: now.toISOString(),
    });

    return {
      backupRunId,
      status: "Requested",
      outputUriPrefix,
      operationName: op.operationName,
    };
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : "Unknown backup export failure";
    await db.setDoc(db.doc(`platformBackupLogs/${backupRunId}`), {
      id: backupRunId,
      projectId: params.projectId,
      databaseId: params.databaseId,
      outputUriPrefix,
      status: "Failed",
      error: errorMsg,
      requestedAt: now.toISOString(),
    });

    await db.setDoc(db.doc(`platformAuditLogs/PAUD-${backupRunId}`), {
      id: `PAUD-${backupRunId}`,
      action: "BackupExportFailed",
      actorUid: "system-scheduler",
      actorName: "Backup Scheduler",
      summary: `Automated Firestore export (${params.databaseId}) failed: ${errorMsg}`,
      timestamp: now.toISOString(),
    });

    return {
      backupRunId,
      status: "Failed",
      outputUriPrefix,
      error: errorMsg,
    };
  }
}
