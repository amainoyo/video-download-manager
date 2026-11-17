import { useEffect, useState, useCallback, useRef } from 'react';
import { api, openEventStream } from '../api';
import type { DownloadTask } from '../types';

export function useTasks(initial: DownloadTask[] = []) {
  const [tasks, setTasks] = useState<Map<string, DownloadTask>>(
    () => new Map(initial.map((t) => [t.id, t]))
  );
  const tasksRef = useRef(tasks);
  tasksRef.current = tasks;

  const upsert = useCallback((t: DownloadTask) => {
    setTasks((prev) => {
      const next = new Map(prev);
      next.set(t.id, t);
      return next;
    });
  }, []);

  const remove = useCallback((id: string) => {
    setTasks((prev) => {
      if (!prev.has(id)) return prev;
      const next = new Map(prev);
      next.delete(id);
      return next;
    });
  }, []);

  const refresh = useCallback(async () => {
    try {
      const { items } = await api.listTasks({ limit: 500 });
      setTasks(new Map(items.map((t) => [t.id, t])));
    } catch (err) {
      console.error('Failed to refresh tasks:', err);
    }
  }, []);

  useEffect(() => {
    refresh();
    const close = openEventStream((task) => {
      upsert(task);
    });
    return () => close();
  }, [refresh, upsert]);

  const list = Array.from(tasks.values()).sort((a, b) => b.createdAt - a.createdAt);

  return { tasks: list, tasksMap: tasks, upsert, remove, refresh };
}