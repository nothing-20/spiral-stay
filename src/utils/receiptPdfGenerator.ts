import { PaymentReceiptData } from "../types/phaseC";

function escapePdfText(text: string): string {
  return text
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

export function buildSinglePagePdfBytes(lines: Array<{ text: string; size?: number; bold?: boolean }>): Uint8Array {
  const cmds: string[] = ["BT"];
  let y = 780;
  for (const line of lines) {
    const size = line.size || 10;
    const font = line.bold ? "/F2" : "/F1";
    cmds.push(`${font} ${size} Tf`);
    cmds.push(`1 0 0 1 48 ${y} Tm`);
    cmds.push(`(${escapePdfText(line.text)}) Tj`);
    y -= size + 7;
    if (y < 48) break;
  }
  cmds.push("ET");
  const contentStream = cmds.join("\n");

  const objects: string[] = [
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> >>\nendobj\n",
    `4 0 obj\n<< /Length ${contentStream.length} >>\nstream\n${contentStream}\nendstream\nendobj\n`,
    "5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    "6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n",
  ];

  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  const encoder = new TextEncoder();
  return encoder.encode(pdf);
}

export function buildPaymentReceiptPdfBytes(data: PaymentReceiptData): Uint8Array {
  const lines: Array<{ text: string; size?: number; bold?: boolean }> = [
    { text: `${data.hostelName} — OFFICIAL ${data.receiptType.toUpperCase()} RECEIPT`, size: 14, bold: true },
    { text: data.hostelAddress ? `Address: ${data.hostelAddress}` : "Spiral Stay SaaS Platform", size: 9 },
    ...(data.hostelContact || data.hostelGst
      ? [{ text: `Contact: ${data.hostelContact || "-"}   GSTIN: ${data.hostelGst || "N/A"}`, size: 9 }]
      : []),
    { text: "--------------------------------------------------------------------------------", size: 9 },
    { text: `Receipt No: ${data.receiptNumber}`, size: 11, bold: true },
    { text: `Payment Date: ${data.paymentDate}     Billing Period: ${data.billingPeriod}`, size: 10 },
    { text: `Verification Status: ${data.verificationLabel}`, size: 10, bold: true },
    { text: "--------------------------------------------------------------------------------", size: 9 },
    { text: `Resident: ${data.tenantName} (${data.tenantId})`, size: 10, bold: true },
    ...(data.roomBed ? [{ text: `Accommodation: ${data.roomBed}`, size: 10 }] : []),
    { text: `Payment Method: ${data.paymentMethod}     Ref/UTR: ${data.transactionReference}`, size: 10 },
    { text: "--------------------------------------------------------------------------------", size: 9 },
    { text: "ITEMIZED BREAKDOWN:", size: 10, bold: true },
    ...data.breakdown.map((b) => ({
      text: `  - ${b.label}: INR ${b.amount.toLocaleString()}`,
      size: 10,
    })),
    { text: "--------------------------------------------------------------------------------", size: 9 },
    { text: `TOTAL AMOUNT: INR ${data.amount.toLocaleString()}`, size: 13, bold: true },
    ...(data.notes ? [{ text: `Notes: ${data.notes}`, size: 9 }] : []),
    { text: "Generated electronically by Spiral Stay OS.", size: 8 },
  ];
  return buildSinglePagePdfBytes(lines);
}

export function downloadPaymentReceiptPdf(data: PaymentReceiptData): void {
  const bytes = buildPaymentReceiptPdfBytes(data);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${data.receiptNumber}.pdf`;
  link.click();
  URL.revokeObjectURL(url);
}

export function downloadTabularPdfReport(input: {
  title: string;
  subtitle: string;
  sections: Array<{ heading: string; rows: Array<[string, string]> }>;
  filename: string;
}): void {
  const lines: Array<{ text: string; size?: number; bold?: boolean }> = [
    { text: input.title, size: 14, bold: true },
    { text: input.subtitle, size: 9 },
    { text: "--------------------------------------------------------------------------------", size: 9 },
  ];
  for (const sec of input.sections) {
    lines.push({ text: sec.heading, size: 11, bold: true });
    for (const [k, v] of sec.rows) {
      lines.push({ text: `  ${k}: ${v}`, size: 9 });
    }
    lines.push({ text: "", size: 6 });
  }
  const bytes = buildSinglePagePdfBytes(lines);
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: "application/pdf" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = input.filename.endsWith(".pdf") ? input.filename : `${input.filename}.pdf`;
  link.click();
  URL.revokeObjectURL(url);
}
