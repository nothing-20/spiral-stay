export type NotificationChannel = "whatsapp" | "email" | "sms";

export interface NotificationDispatchRequest {
  hostelId: string;
  studentId: string;
  channel: NotificationChannel;
  recipientMasked: string;
  messageBody: string;
  idempotencyKey: string;
}

export interface NotificationDispatchResult {
  status: "Sent" | "Failed";
  providerRef?: string;
  failureReason?: string;
}

export interface NotificationProviderAdapter {
  send(request: NotificationDispatchRequest): Promise<NotificationDispatchResult>;
}

/**
 * Provider-independent messaging relay reading webhook URL/token strictly from server env.
 * When credentials are not provisioned yet, returns an explicit Failed result cleanly without fabricating delivery.
 */
export const serverNotificationAdapter: NotificationProviderAdapter = {
  async send(request: NotificationDispatchRequest): Promise<NotificationDispatchResult> {
    const relayUrl = process.env.REMINDER_WEBHOOK_URL?.trim();
    const relayToken = process.env.REMINDER_WEBHOOK_TOKEN?.trim();

    if (!relayUrl) {
      return {
        status: "Failed",
        failureReason:
          "Messaging provider credentials (REMINDER_WEBHOOK_URL) are not configured on backend.",
      };
    }

    try {
      const response = await fetch(relayUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(relayToken ? { Authorization: `Bearer ${relayToken}` } : {}),
          "X-Idempotency-Key": request.idempotencyKey,
        },
        body: JSON.stringify(request),
      });
      if (!response.ok) {
        return {
          status: "Failed",
          failureReason: `Messaging relay responded with HTTP ${response.status}`,
        };
      }
      return {
        status: "Sent",
        providerRef: `MSG-${Date.now().toString(36).toUpperCase()}`,
      };
    } catch (err) {
      return {
        status: "Failed",
        failureReason: err instanceof Error ? err.message : "Messaging network error",
      };
    }
  },
};
