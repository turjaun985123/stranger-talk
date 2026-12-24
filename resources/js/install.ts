import { useSyncExternalStore } from 'react';

interface InstallPromptEvent extends Event {
    prompt: () => Promise<void>;
}

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function set(next: InstallPromptEvent | null) {
    deferred = next;
    listeners.forEach((listener) => listener());
}

/** Runs before React mounts: the browser may offer installation very early. */
export function registerApp() {
    window.addEventListener('beforeinstallprompt', (event) => {
        event.preventDefault();
        set(event as InstallPromptEvent);
    });
    window.addEventListener('appinstalled', () => set(null));
    if (import.meta.env.PROD && 'serviceWorker' in navigator) {
        void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }
}

function subscribe(listener: () => void) {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

/** `prompt` when the browser can install; `ios` when only the Share menu can. */
export function useInstall() {
    const event = useSyncExternalStore(
        subscribe,
        () => deferred,
        () => null,
    );
    const ios =
        typeof window !== 'undefined' &&
        /iphone|ipad|ipod/i.test(navigator.userAgent) &&
        !window.matchMedia('(display-mode: standalone)').matches;
    const prompt = event
        ? () => {
              set(null);
              void event.prompt();
          }
        : null;
    return { prompt, ios };
}
