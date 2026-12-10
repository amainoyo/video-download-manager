import { useEffect, useRef } from 'react';
import { openEventStream } from '../api';

/**
 * Desktop notifications for task completed/failed transitions, gated by the
 * user opt-in stored in localStorage ('vdm:desktopNotify') and the browser
 * Notification permission. Mounted once in App.
 */

const KEY = 'vdm:desktopNotify';
const EVT = 'vdm:notify-setting';

export function isDesktopNotifySupported(): boolean {
  return typeof Notification !== 'undefined';
}

export function isDesktopNotifyOn(): boolean {
  return isDesktopNotifySupported() && localStorage.getItem(KEY) === 'on';
}

export async function setDesktopNotify(on: boolean): Promise<boolean> {
  if (!isDesktopNotifySupported()) return false;
  if (!on) {
    localStorage.setItem(KEY, '');
    window.dispatchEvent(new Event(EVT));
    return false;
  }
  const perm = await Notification.requestPermission();
  const ok = perm === 'granted';
  localStorage.setItem(KEY, ok ? 'on' : '');
  window.dispatchEvent(new Event(EVT));
  return ok;
}

function notify(title: string, body: string) {
  try {
    new Notification(title, { body, icon: '/favicon.svg', tag: 'vdm' });
  } catch {
    /* some browsers require a service worker for ctor; ignore */
  }
}

export function useNotify() {
  const prev = useRef<Map<string, string>>(new Map());
  const enabled = useRef(isDesktopNotifyOn());

  useEffect(() => {
    const sync = () => {
      enabled.current = isDesktopNotifyOn();
    };
    window.addEventListener('storage', sync);
    window.addEventListener(EVT, sync);

    const close = openEventStream((task) => {
      const before = prev.current.get(task.id);
      prev.current.set(task.id, task.status);
      if (!enabled.current || Notification.permission !== 'granted') return;
      // Only notify on a real transition observed while connected
      if (before && before !== 'completed' && task.status === 'completed') {
        notify('✅ 下载完成', task.title);
      } else if (before && before !== 'failed' && task.status === 'failed') {
        notify('❌ 下载失败', `${task.title}${task.errorMessage ? '：' + task.errorMessage : ''}`);
      }
    });

    return () => {
      window.removeEventListener('storage', sync);
      window.removeEventListener(EVT, sync);
      close();
    };
  }, []);
}
