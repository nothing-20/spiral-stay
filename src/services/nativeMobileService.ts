import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { App } from '@capacitor/app';
import { Keyboard } from '@capacitor/keyboard';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';

export type NativePlatform = 'android' | 'ios' | 'web';

const ROOT_EXIT_ROUTES = new Set([
  '/',
  '/login',
  '/register',
  '/dashboard/owner',
  '/dashboard/operations',
  '/tenant',
  '/super-admin',
]);

export function isNativePlatform(): boolean {
  return Capacitor.isNativePlatform();
}

export function syncNativeViewportClass(): boolean {
  if (typeof document === 'undefined') return false;
  const native = isNativePlatform();
  document.documentElement.classList.toggle('native-app', native);
  return native;
}

if (typeof document !== 'undefined') {
  syncNativeViewportClass();
}

export function getNativePlatform(): NativePlatform {
  const platform = Capacitor.getPlatform();
  if (platform === 'android' || platform === 'ios') return platform;
  return 'web';
}

export function isRootExitRoute(pathname: string): boolean {
  const clean = pathname.replace(/\/+$/, '') || '/';
  return ROOT_EXIT_ROUTES.has(clean);
}

export async function syncStatusBarTheme(resolvedTheme: 'light' | 'dark'): Promise<void> {
  if (!isNativePlatform()) return;
  try {
    await StatusBar.setOverlaysWebView({ overlay: false });
    if (resolvedTheme === 'dark') {
      await StatusBar.setStyle({ style: Style.Dark });
      if (getNativePlatform() === 'android') {
        await StatusBar.setBackgroundColor({ color: '#09090b' });
      }
    } else {
      await StatusBar.setStyle({ style: Style.Light });
      if (getNativePlatform() === 'android') {
        await StatusBar.setBackgroundColor({ color: '#ffffff' });
      }
    }
  } catch {
    // StatusBar may be unsupported on some Android OEMs or WebView builds
  }
}

export interface NativeShellCallbacks {
  getCurrentPathname: () => string;
  onNavigateBack: () => void;
  onDismissOverlay?: () => boolean;
}

export function initNativeShell(callbacks: NativeShellCallbacks): () => void {
  const isNative = syncNativeViewportClass();
  if (!isNative) {
    return () => undefined;
  }

  const handles: PluginListenerHandle[] = [];
  let disposed = false;

  const handleFocusIn = (event: FocusEvent) => {
    const target = event.target as HTMLElement | null;
    if (!target) return;
    const tag = target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
      window.setTimeout(() => {
        if (!disposed) {
          target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
      }, 150);
    }
  };
  document.addEventListener('focusin', handleFocusIn, { passive: true });

  const setup = async () => {
    try {
      await StatusBar.setOverlaysWebView({ overlay: false });
    } catch {
      // Ignore overlay configuration failure
    }

    try {
      const backHandle = await App.addListener('backButton', ({ canGoBack }) => {
        // 1. Allow open dialogs / sheets / mobile drawers to consume back press first
        if (callbacks.onDismissOverlay && callbacks.onDismissOverlay()) {
          return;
        }
        const currentPath = callbacks.getCurrentPathname();
        // 2. Navigate back inside app history when not on a top-level root screen
        if (!isRootExitRoute(currentPath) && canGoBack) {
          callbacks.onNavigateBack();
          return;
        }
        // 3. Exit app cleanly on root screens
        void App.exitApp();
      });
      if (!disposed) handles.push(backHandle);
      else void backHandle.remove();
    } catch {
      // Ignore if App listener cannot attach
    }

    try {
      const showHandle = await Keyboard.addListener('keyboardWillShow', (info) => {
        if (typeof document !== 'undefined') {
          document.body.classList.add('keyboard-open');
          document.documentElement.style.setProperty('--keyboard-height', `${info.keyboardHeight}px`);
        }
      });
      const hideHandle = await Keyboard.addListener('keyboardWillHide', () => {
        if (typeof document !== 'undefined') {
          document.body.classList.remove('keyboard-open');
          document.documentElement.style.setProperty('--keyboard-height', '0px');
        }
      });
      if (!disposed) {
        handles.push(showHandle, hideHandle);
      } else {
        void showHandle.remove();
        void hideHandle.remove();
      }
    } catch {
      // Ignore keyboard setup errors on unsupported runtimes
    }

    try {
      await SplashScreen.hide();
    } catch {
      // Ignore splash hide errors
    }
  };

  void setup();

  return () => {
    disposed = true;
    document.removeEventListener('focusin', handleFocusIn);
    if (typeof document !== 'undefined') {
      document.documentElement.classList.remove('native-app');
      document.body.classList.remove('keyboard-open');
    }
    for (const h of handles) {
      void h.remove();
    }
  };
}
