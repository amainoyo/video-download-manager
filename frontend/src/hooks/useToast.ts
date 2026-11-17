import { useEffect, useState, useCallback } from 'react';

export interface Toast {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
  duration?: number;
}

let listeners: ((toasts: Toast[]) => void)[] = [];
let store: Toast[] = [];

function emit() {
  for (const l of listeners) l(store);
}

export function toast(type: Toast['type'], message: string, duration = 4000) {
  const id = Math.random().toString(36).slice(2);
  store = [...store, { id, type, message, duration }];
  emit();
  setTimeout(() => {
    store = store.filter((t) => t.id !== id);
    emit();
  }, duration);
}

export function useToasts() {
  const [toasts, setToasts] = useState<Toast[]>(store);
  useEffect(() => {
    const fn = (next: Toast[]) => setToasts(next);
    listeners.push(fn);
    return () => {
      listeners = listeners.filter((l) => l !== fn);
    };
  }, []);
  const dismiss = useCallback(
    (id: string) => {
      store = store.filter((t) => t.id !== id);
      emit();
    },
    []
  );
  return { toasts, dismiss };
}