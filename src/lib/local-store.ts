"use client";

import { useSyncExternalStore } from "react";
import type { ClientModeConfig } from "./format";

const PREFIX = "fv:";

interface ReactiveStore<T> {
  get(): T;
  set(next: T): T;
  update(fn: (curr: T) => T): T;
  subscribe(listener: () => void): () => void;
  getServerSnapshot(): T;
}

function createStore<T>(key: string, fallback: T): ReactiveStore<T> {
  const storageKey = PREFIX + key;
  const listeners = new Set<() => void>();
  let cachedRaw: string | null | undefined = undefined;
  let cachedValue: T = fallback;

  function notify() {
    listeners.forEach((fn) => fn());
  }

  function get(): T {
    if (typeof window === "undefined") return fallback;
    try {
      const raw = window.localStorage.getItem(storageKey);
      if (raw === cachedRaw) return cachedValue;
      cachedRaw = raw;
      cachedValue = raw ? (JSON.parse(raw) as T) : fallback;
      return cachedValue;
    } catch {
      return fallback;
    }
  }

  function set(next: T): T {
    cachedValue = next;
    if (typeof window !== "undefined") {
      try {
        const raw = JSON.stringify(next);
        cachedRaw = raw;
        window.localStorage.setItem(storageKey, raw);
      } catch {
        // Private mode / quota exceeded: keep working in-memory.
      }
    }
    notify();
    return next;
  }

  function update(fn: (curr: T) => T): T {
    return set(fn(get()));
  }

  function subscribe(listener: () => void) {
    listeners.add(listener);
    const onStorage = (e: StorageEvent) => {
      if (e.key === storageKey) {
        cachedRaw = undefined;
        listener();
      }
    };
    if (typeof window !== "undefined") {
      window.addEventListener("storage", onStorage);
    }
    return () => {
      listeners.delete(listener);
      if (typeof window !== "undefined") {
        window.removeEventListener("storage", onStorage);
      }
    };
  }

  return {
    get,
    set,
    update,
    subscribe,
    getServerSnapshot: () => fallback,
  };
}

export function useStore<T>(store: ReactiveStore<T>): T {
  return useSyncExternalStore(store.subscribe, store.get, store.getServerSnapshot);
}

const HISTORY_LIMIT = 8;
const FAVORITES_LIMIT = 60;
const GARAGE_LIMIT = 6;
const STOCK_LIMIT = 6;
const COMPARE_LIMIT = 3;

const EMPTY_STRINGS: string[] = [];
const EMPTY_NUMBERS: number[] = [];
const EMPTY_NOTES: Record<number, string> = {};

const historyBase = createStore<string[]>("history", EMPTY_STRINGS);
export const searchHistory = {
  ...historyBase,
  push(query: string): string[] {
    const value = query.trim();
    if (!value) return historyBase.get();
    return historyBase.update((curr) =>
      [value, ...curr.filter((item) => item !== value)].slice(0, HISTORY_LIMIT)
    );
  },
  clear(): string[] {
    return historyBase.set(EMPTY_STRINGS);
  },
};

const favoritesBase = createStore<number[]>("favorites", EMPTY_NUMBERS);
export const favorites = {
  ...favoritesBase,
  toggle(id: number): { ids: number[]; active: boolean } {
    const current = favoritesBase.get();
    const active = current.includes(id);
    const ids = active
      ? current.filter((item) => item !== id)
      : [id, ...current].slice(0, FAVORITES_LIMIT);
    favoritesBase.set(ids);
    return { ids, active };
  },
};

export interface GaragePreset {
  key: string;
  brandId?: number;
  modelId?: number;
  ecuId?: number;
  label: string;
}

const EMPTY_GARAGE: GaragePreset[] = [];
const garageBase = createStore<GaragePreset[]>("garage", EMPTY_GARAGE);
export const garage = {
  ...garageBase,
  save(preset: Omit<GaragePreset, "key">): GaragePreset[] {
    const key = [preset.brandId, preset.modelId, preset.ecuId].join("-");
    if (key === "--") return garageBase.get();
    return garageBase.update((curr) =>
      [{ ...preset, key }, ...curr.filter((item) => item.key !== key)].slice(0, GARAGE_LIMIT)
    );
  },
  remove(key: string): GaragePreset[] {
    return garageBase.update((curr) => curr.filter((item) => item.key !== key));
  },
};

export interface StockLookup {
  name: string;
  sha: string;
  count: number;
  sw?: string;
}

const EMPTY_STOCKS: StockLookup[] = [];
const stockBase = createStore<StockLookup[]>("stocks", EMPTY_STOCKS);
export const stockHistory = {
  ...stockBase,
  push(entry: StockLookup): StockLookup[] {
    return stockBase.update((curr) =>
      [entry, ...curr.filter((item) => item.sha !== entry.sha)].slice(0, STOCK_LIMIT)
    );
  },
  clear(): StockLookup[] {
    return stockBase.set(EMPTY_STOCKS);
  },
};

/** Flasher tools the master owns (PCMflash, BitBox, CombiLoader, ...). */
export const myToolsStore = createStore<string[]>("tools", EMPTY_STRINGS);
export const myTools = {
  ...myToolsStore,
  toggle(tool: string): string[] {
    return myToolsStore.update((curr) =>
      curr.includes(tool) ? curr.filter((t) => t !== tool) : [...curr, tool]
    );
  },
  clear(): string[] {
    return myToolsStore.set(EMPTY_STRINGS);
  },
};

/** Private per-firmware notes kept in the master's browser. */
const notesBase = createStore<Record<number, string>>("tune_notes", EMPTY_NOTES);
export const tuneNotes = {
  ...notesBase,
  save(tuneId: number, text: string): Record<number, string> {
    const trimmed = text.trim();
    return notesBase.update((curr) => {
      const next = { ...curr };
      if (trimmed) next[tuneId] = trimmed.slice(0, 500);
      else delete next[tuneId];
      return next;
    });
  },
};

/** Up to 3 firmware tunes queued for side-by-side comparison. */
const compareBase = createStore<number[]>("compare", EMPTY_NUMBERS);
export const compareStore = {
  ...compareBase,
  limit: COMPARE_LIMIT,
  toggle(id: number): { ids: number[]; added: boolean; full: boolean } {
    const curr = compareBase.get();
    if (curr.includes(id)) {
      const ids = curr.filter((x) => x !== id);
      compareBase.set(ids);
      return { ids, added: false, full: false };
    }
    if (curr.length >= COMPARE_LIMIT) {
      return { ids: curr, added: false, full: true };
    }
    const ids = [...curr, id];
    compareBase.set(ids);
    return { ids, added: true, full: false };
  },
  remove(id: number) {
    compareBase.update((curr) => curr.filter((x) => x !== id));
  },
  clear() {
    compareBase.set(EMPTY_NUMBERS);
  },
};

/** Customer-facing mode: swap wholesale file prices for retail quote (or hide). */
export const DEFAULT_CLIENT_MODE: ClientModeConfig = {
  enabled: false,
  markupType: "fixed",
  markupValue: 8000,
  hidePrice: false,
};
export const clientModeStore = createStore<ClientModeConfig>("client_mode", DEFAULT_CLIENT_MODE);

/** Cross-component signal so the stock matcher or log parser can jump to catalog. */
export interface SearchJump {
  query?: string;
  tag?: string;
}
const searchListeners = new Set<(payload: SearchJump) => void>();

export const searchBus = {
  emit(payload: string | SearchJump) {
    const normalized = typeof payload === "string" ? { query: payload } : payload;
    searchListeners.forEach((fn) => fn(normalized));
  },
  subscribe(fn: (payload: SearchJump) => void) {
    searchListeners.add(fn);
    return () => {
      searchListeners.delete(fn);
    };
  },
};

/** Global drag-and-drop handoff into StockMatcherPanel. */
let pendingDroppedFile: File | null = null;
const dropListeners = new Set<(file: File) => void>();

export const fileDropBus = {
  emit(file: File) {
    pendingDroppedFile = file;
    dropListeners.forEach((fn) => fn(file));
  },
  consume(): File | null {
    const f = pendingDroppedFile;
    pendingDroppedFile = null;
    return f;
  },
  subscribe(fn: (file: File) => void) {
    dropListeners.add(fn);
    return () => {
      dropListeners.delete(fn);
    };
  },
};
