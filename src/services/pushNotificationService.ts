import { type PluginListenerHandle } from '@capacitor/core';
import { PushNotifications, type Token, type PushNotificationSchema, type ActionPerformed } from '@capacitor/push-notifications';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, isFirebaseConfigured } from '../firebase/config';
import { getNativePlatform, isNativePlatform } from './nativeMobileService';
import { monitoringService } from './monitoringService';

const FCM_TOKEN_KEY = 'hostelos_fcm_token';
const PUSH_PERMISSION_KEY = 'hostelos_push_permission';
export const DEFAULT_ANDROID_NOTIFICATION_CHANNEL_ID = 'spiral_stay_alerts';

export interface PushStatusSummary {
  supported: boolean;
  platform: 'android' | 'ios' | 'web';
  permission: 'granted' | 'denied' | 'prompt' | 'unsupported';
  tokenRegistered: boolean;
  tokenPreview?: string;
  channelId?: string;
  lastError?: string;
}

function hashTokenId(token: string): string {
  // Deterministic non-cryptographic short key so long FCM/APNs tokens are valid Firestore doc IDs
  let h1 = 0x811c9dc5;
  for (let i = 0; i < token.length; i++) {
    h1 ^= token.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193);
  }
  return `tok_${(h1 >>> 0).toString(16)}`;
}

let activePushHandles: PluginListenerHandle[] = [];
let activePushUid: string | null = null;
let lastPushError: string | undefined;

function normalizePushRegistrationError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || 'Push registration failed');
  if (/Default FirebaseApp is not initialized/i.test(raw)) {
    return 'Native Firebase Messaging config (android/app/google-services.json) is not bundled in this APK yet.';
  }
  return raw;
}

export const pushNotificationService = {
  async getStatus(): Promise<PushStatusSummary> {
    const platform = getNativePlatform();
    const cachedToken =
      typeof localStorage !== 'undefined' ? localStorage.getItem(FCM_TOKEN_KEY) : null;

    if (!isNativePlatform()) {
      return {
        supported: false,
        platform,
        permission: 'unsupported',
        tokenRegistered: false,
      };
    }

    try {
      const perm = await PushNotifications.checkPermissions();
      const normalized: PushStatusSummary['permission'] =
        perm.receive === 'granted'
          ? 'granted'
          : perm.receive === 'denied'
            ? 'denied'
            : 'prompt';
      return {
        supported: true,
        platform,
        permission: normalized,
        tokenRegistered: Boolean(cachedToken),
        tokenPreview: cachedToken ? `${cachedToken.slice(0, 8)}...${cachedToken.slice(-4)}` : undefined,
        channelId: platform === 'android' ? DEFAULT_ANDROID_NOTIFICATION_CHANNEL_ID : undefined,
        lastError: lastPushError,
      };
    } catch {
      return {
        supported: true,
        platform,
        permission: 'prompt',
        tokenRegistered: Boolean(cachedToken),
        channelId: platform === 'android' ? DEFAULT_ANDROID_NOTIFICATION_CHANNEL_ID : undefined,
        lastError: lastPushError,
      };
    }
  },

  async registerDeviceForUser(params: {
    uid: string;
    hostelId?: string;
    organisationId?: string;
    onForegroundAlert?: (title: string, body: string) => void;
    onNotificationRoute?: (route: string) => void;
  }): Promise<{ registered: boolean; permission: string; error?: string }> {
    if (!isNativePlatform() || !params.uid) {
      return { registered: false, permission: 'unsupported' };
    }

    lastPushError = undefined;
    await pushNotificationService.cleanupListeners();
    activePushUid = params.uid;

    const currentPerm = await PushNotifications.checkPermissions();
    let receiveStatus = currentPerm.receive;
    if (receiveStatus === 'prompt' || receiveStatus === 'prompt-with-rationale') {
      const requested = await PushNotifications.requestPermissions();
      receiveStatus = requested.receive;
    }

    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PUSH_PERMISSION_KEY, receiveStatus);
    }

    if (receiveStatus !== 'granted') {
      return { registered: false, permission: receiveStatus };
    }

    if (getNativePlatform() === 'android') {
      await PushNotifications.createChannel({
        id: DEFAULT_ANDROID_NOTIFICATION_CHANNEL_ID,
        name: 'Spiral Stay Alerts',
        description: 'Rent dues, approvals, resident requests, and property alerts',
        importance: 4,
        visibility: 1,
        sound: 'default',
        vibration: true,
      }).catch(() => undefined);
    }

    const regHandle = await PushNotifications.addListener('registration', (token: Token) => {
      if (!token.value || activePushUid !== params.uid) return;
      lastPushError = undefined;
      const previousToken =
        typeof localStorage !== 'undefined' ? localStorage.getItem(FCM_TOKEN_KEY) : null;
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(FCM_TOKEN_KEY, token.value);
      }
      if (isFirebaseConfigured && db) {
        if (previousToken && previousToken !== token.value) {
          const oldTokenDocId = hashTokenId(previousToken);
          void deleteDoc(doc(db, 'users', params.uid, 'deviceTokens', oldTokenDocId)).catch(
            () => undefined
          );
        }
        const tokenDocId = hashTokenId(token.value);
        void setDoc(
          doc(db, 'users', params.uid, 'deviceTokens', tokenDocId),
          {
            id: tokenDocId,
            uid: params.uid,
            token: token.value,
            platform: getNativePlatform(),
            hostelId: params.hostelId || null,
            organisationId: params.organisationId || null,
            updatedAt: new Date().toISOString(),
            cloudUpdatedAt: serverTimestamp(),
          },
          { merge: true }
        ).catch((err) => {
          monitoringService.captureException(err, 'push-token-persist');
        });
      }
    });

    const errHandle = await PushNotifications.addListener('registrationError', (error) => {
      const msg = normalizePushRegistrationError(error.error || 'Push registration failed');
      lastPushError = msg;
      monitoringService.captureException(msg, 'push-register');
    });

    const recvHandle = await PushNotifications.addListener(
      'pushNotificationReceived',
      (notification: PushNotificationSchema) => {
        const title = notification.title || 'Spiral Stay Update';
        const body = notification.body || '';
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('hostelos_notifications_updated'));
          window.dispatchEvent(
            new CustomEvent('hostelos_push_foreground', { detail: { title, body } })
          );
        }
        params.onForegroundAlert?.(title, body);
      }
    );

    const actionHandle = await PushNotifications.addListener(
      'pushNotificationActionPerformed',
      (action: ActionPerformed) => {
        const route = action.notification?.data?.route;
        if (
          typeof route === 'string' &&
          !route.startsWith('//') &&
          (route.startsWith('/dashboard') || route.startsWith('/tenant') || route.startsWith('/super-admin'))
        ) {
          params.onNotificationRoute?.(route);
        }
      }
    );

    activePushHandles = [regHandle, errHandle, recvHandle, actionHandle];
    try {
      await PushNotifications.register();
      return { registered: true, permission: receiveStatus };
    } catch (err) {
      const message = normalizePushRegistrationError(err);
      lastPushError = message;
      await pushNotificationService.cleanupListeners();
      monitoringService.captureException(message, 'push-register');
      return { registered: false, permission: receiveStatus, error: message };
    }
  },

  async unregisterDeviceForUser(uid?: string | null): Promise<void> {
    await pushNotificationService.cleanupListeners();
    activePushUid = null;
    const cachedToken =
      typeof localStorage !== 'undefined' ? localStorage.getItem(FCM_TOKEN_KEY) : null;
    if (uid && cachedToken && isFirebaseConfigured && db) {
      const tokenDocId = hashTokenId(cachedToken);
      await deleteDoc(doc(db, 'users', uid, 'deviceTokens', tokenDocId)).catch(() => undefined);
    }
    if (isNativePlatform()) {
      await PushNotifications.unregister().catch(() => undefined);
    }
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(FCM_TOKEN_KEY);
      localStorage.removeItem(PUSH_PERMISSION_KEY);
    }
  },

  async cleanupListeners(): Promise<void> {
    for (const handle of activePushHandles) {
      await handle.remove().catch(() => undefined);
    }
    activePushHandles = [];
  },
};
