export function maskAadhaarNumber(aadhaar?: string, canViewRaw = false): string {
  if (!aadhaar) return "Not uploaded";
  const digits = aadhaar.replace(/\D/g, "");
  if (canViewRaw) return aadhaar;
  if (digits.length < 4) return "XXXX-XXXX-XXXX";
  return `XXXX-XXXX-${digits.slice(-4)}`;
}

export function maskPhoneNumber(phone?: string, canViewRaw = true): string {
  if (!phone) return "N/A";
  if (canViewRaw) return phone;
  const digits = phone.replace(/\D/g, "");
  if (digits.length <= 4) return "****";
  return `${"*".repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
}

export function maskPanNumber(pan?: string, canViewRaw = false): string {
  if (!pan) return "Not provided";
  if (canViewRaw) return pan;
  const clean = pan.trim().toUpperCase();
  if (clean.length < 4) return "**********";
  return `${clean.slice(0, 2)}******${clean.slice(-2)}`;
}
