import { useEffect, useState } from "react";

export function generateClientRequestId(prefix = "PAY"): string {
  const cleanPrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, "") || "PAY";
  const timePart = Date.now().toString(36).toUpperCase();
  const randomPart =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase()
      : Math.random().toString(36).substring(2, 10).toUpperCase();
  return `${cleanPrefix}-${timePart}-${randomPart}`;
}

export interface PaymentRequestController {
  getCurrentId: () => string | null;
  beginNew: () => string;
  tryBeginSubmit: () => string | null;
  markSucceeded: () => void;
  markFailed: () => void;
  isSubmitting: () => boolean;
}

/**
 * Coordinates unique clientRequestId generation across intentional submissions,
 * double-click guards, and network-interruption retries.
 */
export function createPaymentRequestController(prefix = "PAY"): PaymentRequestController {
  let currentId: string | null = null;
  let submitting = false;

  return {
    getCurrentId: () => currentId,
    beginNew: () => {
      submitting = false;
      currentId = generateClientRequestId(prefix);
      return currentId;
    },
    tryBeginSubmit: () => {
      if (submitting) {
        return null;
      }
      submitting = true;
      if (!currentId) {
        currentId = generateClientRequestId(prefix);
      }
      return currentId;
    },
    markSucceeded: () => {
      submitting = false;
      currentId = null;
    },
    markFailed: () => {
      submitting = false;
      // Intentionally preserve currentId so the next retry sends the same clientRequestId
    },
    isSubmitting: () => submitting,
  };
}

export function usePaymentSubmissionKey(
  isOpen: boolean,
  intentKey = "",
  prefix = "PAY"
) {
  const [controller] = useState<PaymentRequestController>(() =>
    createPaymentRequestController(prefix)
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (isOpen) {
      controller.beginNew();
    }
  }, [isOpen, intentKey, controller]);

  const tryBeginSubmit = (): string | null => {
    const reqId = controller.tryBeginSubmit();
    if (reqId) {
      setIsSubmitting(true);
    }
    return reqId;
  };

  const markSucceeded = () => {
    controller.markSucceeded();
    setIsSubmitting(false);
  };

  const markFailed = () => {
    controller.markFailed();
    setIsSubmitting(false);
  };

  const resetForNewPayment = () => {
    controller.beginNew();
    setIsSubmitting(false);
  };

  return {
    isSubmitting,
    tryBeginSubmit,
    markSucceeded,
    markFailed,
    resetForNewPayment,
  };
}
