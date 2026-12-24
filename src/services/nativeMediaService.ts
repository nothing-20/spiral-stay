import { Capacitor } from '@capacitor/core';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

export function isNativeCameraAvailable(): boolean {
  return Capacitor.isNativePlatform();
}

async function ensureCameraAndPhotoPermissions(): Promise<void> {
  const perms = await Camera.checkPermissions();
  if (perms.camera === 'granted' && (perms.photos === 'granted' || perms.photos === 'limited')) {
    return;
  }
  const requested = await Camera.requestPermissions({ permissions: ['camera', 'photos'] });
  if (requested.camera === 'denied') {
    throw new Error(
      'Camera permission was denied. Enable Camera access for Spiral Stay in device settings.'
    );
  }
}

export async function capturePhotoDataUrl(): Promise<string> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('Native camera capture is only available inside the mobile app.');
  }
  await ensureCameraAndPhotoPermissions();
  const photo = await Camera.getPhoto({
    quality: 85,
    allowEditing: false,
    resultType: CameraResultType.DataUrl,
    source: CameraSource.Camera,
    correctOrientation: true,
    width: 1280,
  });
  if (!photo.dataUrl) {
    throw new Error('No photo data returned from camera.');
  }
  return photo.dataUrl;
}

export async function captureDocumentFile(filePrefix = 'kyc_scan'): Promise<File> {
  if (!Capacitor.isNativePlatform()) {
    throw new Error('Native document camera capture is only available inside the mobile app.');
  }
  await ensureCameraAndPhotoPermissions();
  const photo = await Camera.getPhoto({
    quality: 90,
    allowEditing: false,
    resultType: CameraResultType.DataUrl,
    source: CameraSource.Prompt,
    promptLabelHeader: 'Capture or Select Document',
    promptLabelPhoto: 'Choose from Photos',
    promptLabelPicture: 'Take Photo',
    correctOrientation: true,
    width: 1600,
  });
  if (!photo.dataUrl) {
    throw new Error('Document selection was cancelled.');
  }

  const resp = await fetch(photo.dataUrl);
  const blob = await resp.blob();
  if (blob.size > MAX_UPLOAD_BYTES) {
    throw new Error('Captured document exceeds 10 MB maximum upload limit.');
  }
  const ext = (photo.format || 'jpeg').toLowerCase() === 'png' ? 'png' : 'jpg';
  const safePrefix = filePrefix.replace(/[^a-zA-Z0-9_-]/g, '_');
  return new File([blob], `${safePrefix}_${Date.now()}.${ext}`, {
    type: blob.type || (ext === 'png' ? 'image/png' : 'image/jpeg'),
  });
}
