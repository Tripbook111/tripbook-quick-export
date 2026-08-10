import { useEffect, useRef } from "react";
import {
  deleteSharedItems,
  saveSharedSettings,
  upsertSharedItems,
  type SharedCollectionName,
} from "./serverApi";
import type { AppSettings } from "../types";

export type SyncStatus = "idle" | "saving" | "saved" | "error";

const serialized = (value: unknown) => JSON.stringify(value);

export function useSharedCollectionSync<T extends { id: string }>(
  collection: SharedCollectionName,
  items: T[],
  initialItems: T[],
  onStatus: (status: SyncStatus, message?: string) => void,
) {
  const known = useRef(new Map(initialItems.map((item) => [item.id, serialized(item)])));

  useEffect(() => {
    const timer = window.setTimeout(async () => {
      const currentIds = new Set(items.map((item) => item.id));
      const changed = items.filter((item) => known.current.get(item.id) !== serialized(item));
      const removed = Array.from(known.current.keys()).filter((id) => !currentIds.has(id));
      if (!changed.length && !removed.length) return;
      onStatus("saving");
      try {
        if (changed.length) await upsertSharedItems(collection, changed);
        if (removed.length) await deleteSharedItems(collection, removed);
        changed.forEach((item) => known.current.set(item.id, serialized(item)));
        removed.forEach((id) => known.current.delete(id));
        onStatus("saved");
      } catch (error) {
        onStatus("error", error instanceof Error ? error.message : "共享数据保存失败");
      }
    }, 700);
    return () => window.clearTimeout(timer);
  }, [collection, items, onStatus]);
}

export function useSharedSettingsSync(
  settings: AppSettings,
  initialSettings: AppSettings | null,
  onStatus: (status: SyncStatus, message?: string) => void,
) {
  const known = useRef(initialSettings ? serialized(initialSettings) : "");

  useEffect(() => {
    const next = serialized(settings);
    if (known.current === next) return;
    const timer = window.setTimeout(async () => {
      onStatus("saving");
      try {
        await saveSharedSettings(settings);
        known.current = next;
        onStatus("saved");
      } catch (error) {
        onStatus("error", error instanceof Error ? error.message : "共享设置保存失败");
      }
    }, 900);
    return () => window.clearTimeout(timer);
  }, [onStatus, settings]);
}
