import { HostelDocument } from "../types/document";

export type DocumentPreviewKind = "image" | "pdf" | "text" | "other";

/**
 * Classifies how a stored document or digital agreement should be previewed.
 */
export function getDocumentPreviewKind(
  fileName?: string,
  mimeType?: string,
  url?: string,
  textContent?: string
): DocumentPreviewKind {
  const mime = (mimeType || "").toLowerCase();
  const name = (fileName || "").toLowerCase();
  const targetUrl = (url || "").toLowerCase();

  if (
    mime.startsWith("image/") ||
    targetUrl.startsWith("data:image/") ||
    /\.(jpe?g|png|webp|gif|heic|heif)(\?|$)/i.test(name) ||
    /\.(jpe?g|png|webp|gif|heic|heif)(\?|$)/i.test(targetUrl)
  ) {
    return "image";
  }

  if (
    mime === "application/pdf" ||
    targetUrl.startsWith("data:application/pdf") ||
    /\.pdf(\?|$)/i.test(name) ||
    /\.pdf(\?|$)/i.test(targetUrl)
  ) {
    return "pdf";
  }

  if (
    Boolean(textContent && textContent.trim().length > 0) ||
    mime.startsWith("text/") ||
    /\.txt(\?|$)/i.test(name)
  ) {
    return "text";
  }

  return "other";
}

/**
 * Returns the stored plain-text content or synthesizes a clean readable agreement summary
 * for legacy digitally signed records created without an attached Storage file.
 */
export function buildReadableDocumentText(doc: HostelDocument): string | null {
  if (doc.textContent && doc.textContent.trim().length > 0) {
    return doc.textContent;
  }
  const isTextOrDigitalAgreement =
    (doc.mimeType || "").toLowerCase().startsWith("text/") ||
    doc.fileName.toLowerCase().endsWith(".txt") ||
    doc.tags.some((t) => t.toLowerCase().includes("digital-signed"));

  if (!isTextOrDigitalAgreement) {
    return null;
  }

  return [
    "SPIRAL STAY — DIGITAL DOCUMENT RECORD",
    `Document ID: ${doc.id}`,
    `Title: ${doc.name}`,
    `Category: ${doc.type}`,
    `Attached To: ${doc.entityType} — ${doc.entityName} (${doc.entityId})`,
    `Verification Status: ${doc.verificationStatus}`,
    `Recorded At: ${new Date(doc.uploadedAt).toLocaleString()}`,
    `Recorded By: ${doc.uploadedBy}`,
    doc.notes ? `\nDetails / Signature Audit:\n${doc.notes}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/**
 * Triggers a clean browser download for plain-text / digital agreement content.
 */
export function triggerTextDownload(fileName: string, content: string): void {
  const safeName = fileName.toLowerCase().endsWith(".txt") ? fileName : `${fileName}.txt`;
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = safeName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
