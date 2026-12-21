export function installBrowserMocks(): void {
  const store = new Map<string, string>();
  const listeners = new Map<string, Set<(event: Event) => void>>();

  const localStorageMock = {
    getItem(key: string): string | null {
      return store.has(key) ? store.get(key)! : null;
    },
    setItem(key: string, value: string): void {
      store.set(key, String(value));
    },
    removeItem(key: string): void {
      store.delete(key);
    },
    clear(): void {
      store.clear();
    },
    key(index: number): string | null {
      return Array.from(store.keys())[index] ?? null;
    },
    get length(): number {
      return store.size;
    },
  };

  class CustomEventPolyfill {
    type: string;
    constructor(type: string) {
      this.type = type;
    }
  }

  const windowMock = {
    addEventListener(type: string, cb: (event: Event) => void) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(cb);
    },
    removeEventListener(type: string, cb: (event: Event) => void) {
      listeners.get(type)?.delete(cb);
    },
    dispatchEvent(event: { type: string }) {
      listeners.get(event.type)?.forEach((cb) => cb(event as Event));
      return true;
    },
    location: { pathname: "/" },
  };

  (globalThis as any).localStorage = localStorageMock;
  (globalThis as any).window = windowMock;
  if (!(globalThis as any).Event) {
    (globalThis as any).Event = CustomEventPolyfill;
  }
}

installBrowserMocks();
