import { HostelDocument } from "../types/document";
import { buildSinglePagePdfBytes } from "./receiptPdfGenerator";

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

function wrapPdfLine(line: string, maxChars = 84): string[] {
  const trimmed = line.replace(/\r/g, "");
  if (trimmed.length <= maxChars) return [trimmed];
  const words = trimmed.split(/\s+/);
  const wrapped: string[] = [];
  let current = "";
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars) {
      current += ` ${word}`;
    } else {
      wrapped.push(current);
      current = word;
    }
  }
  if (current) wrapped.push(current);
  return wrapped;
}

/**
 * Normalizes a document filename so generated downloads always use the `.pdf` extension.
 */
export function toPdfFileName(fileName: string): string {
  const cleaned = fileName.trim() || "spiral-stay-document";
  const withoutTextExt = cleaned.replace(/\.(txt|text)$/i, "");
  return withoutTextExt.toLowerCase().endsWith(".pdf")
    ? withoutTextExt
    : `${withoutTextExt}.pdf`;
}

/**
 * Encodes plain-text / digital agreement content into a valid single-page PDF (`Uint8Array`).
 */
export function buildTextDocumentPdfBytes(title: string, content: string): Uint8Array {
  const lines: Array<{ text: string; size?: number; bold?: boolean }> = [
    { text: title || "SPIRAL STAY — OFFICIAL DOCUMENT", size: 13, bold: true },
    { text: "--------------------------------------------------------------------------------", size: 9 },
  ];

  for (const rawLine of content.split("\n")) {
    const wrapped = wrapPdfLine(rawLine);
    for (const part of wrapped) {
      const isHeading = /^(SPIRAL STAY|Terms & Declaration|Details \/ Signature Audit)/i.test(part);
      lines.push({
        text: part,
        size: isHeading ? 10 : 9,
        bold: isHeading,
      });
    }
  }

  lines.push({ text: "--------------------------------------------------------------------------------", size: 9 });
  lines.push({ text: "Generated electronically by Spiral Stay OS.", size: 8 });
  return buildSinglePagePdfBytes(lines);
}

/**
 * Creates a PDF `File` instance for uploading digitally signed admission agreements to Firebase Storage.
 */
export function buildDigitalAgreementPdfFile(
  studentId: string,
  agreementText: string,
  docTitle?: string
): File {
  const bytes = buildTextDocumentPdfBytes(
    docTitle || "SPIRAL STAY — DIGITAL RESIDENCY ADMISSION AGREEMENT",
    agreementText
  );
  return new File(
    [bytes.buffer as ArrayBuffer],
    `digital_agreement_${studentId}.pdf`,
    { type: "application/pdf" }
  );
}

/**
 * Triggers a clean browser download of a formatted PDF document (`application/pdf`).
 */
export function triggerPdfDownload(fileName: string, content: string, title?: string): void {
  const bytes = buildTextDocumentPdfBytes(title || fileName, content);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = toPdfFileName(fileName);
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Safely opens or downloads both HTTPS Storage URLs and inline base64 `data:` URLs without
 * triggering browser top-frame data-URL navigation blocks.
 */
export function openOrDownloadDocumentUrl(
  url: string,
  fileName: string,
  mode: "open" | "download" = "open"
): void {
  if (!url.startsWith("data:")) {
    if (mode === "open") {
      window.open(url, "_blank", "noopener,noreferrer");
      return;
    }
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = fileName;
    anchor.target = "_blank";
    anchor.rel = "noreferrer";
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
    return;
  }

  const commaIdx = url.indexOf(",");
  if (commaIdx === -1) return;
  const header = url.slice(5, commaIdx);
  const mimeType = header.split(";")[0] || "application/octet-stream";
  const body = url.slice(commaIdx + 1);
  const isBase64 = header.includes(";base64");
  const binary = isBase64 ? atob(body) : decodeURIComponent(body);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const blobUrl = URL.createObjectURL(new Blob([bytes], { type: mimeType }));
  if (mode === "open") {
    window.open(blobUrl, "_blank", "noopener,noreferrer");
  } else {
    const anchor = document.createElement("a");
    anchor.href = blobUrl;
    anchor.download = fileName;
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  }
  setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);
}
