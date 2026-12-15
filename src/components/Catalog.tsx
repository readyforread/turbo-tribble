"use client";

import { useSearchParams } from "next/navigation";
import {
  useEffect, useMemo, useRef, useState, type ClipboardEvent, type ReactNode,
} from "react";
import {
  ArrowDownWideNarrow, BookmarkPlus, CarFront, Check, ChevronDown, Clock, Cpu,
  FileSearch, FileText, Layers, Layers2, LayoutGrid, List, Loader2, RotateCcw,
  RussianRuble, Search, Send, Star, Upload, Wrench, X, type LucideIcon,
} from "lucide-react";
import {
  catalogLabel, extractDtcCodes, FLASHER_TOOLS, QUICK_FILTER_TAGS,
  type ClientModeConfig, type FirmwareTuneDTO,
} from "@/lib/format";
import { hapticImpact, hapticSelection } from "@/lib/twa";
import {
  compareStore, favorites as favStore, garage as garageStore, myTools,
  searchBus, searchHistory as historyStore, tuneNotes, useStore,
  type GaragePreset,
} from "@/lib/local-store";
import { FirmwareGrid, type OwnedTuneInfo } from "./FirmwareCard";
import type { CustomRequestPrefill } from "./CustomRequestModal";
import styles from "./Catalog.module.css";

type Option = { id: number; name: string; tunesCount: number };
type Model = Option & { generation: string; brandId: number };
type FilterData = { brands: Option[]; models: Model[]; ecus: Option[] };

type Suggestion =
  | { kind: "dtc"; code: string; title: string; tag: string }
  | { kind: "id"; value: string; vehicle: string; ecu: string }
  | { kind: "model"; id: number; brandId: number; value: string; hint: string }
  | { kind: "ecu"; id: number; value: string; hint: string }
  | { kind: "brand"; id: number; value: string; hint: string };

export interface CatalogData {
  initialTunes: FirmwareTuneDTO[];
  initialBrands: Option[];
  initialEcus: Option[];
  initialTotals: { brands: number; stocks: number; tunes: number };
}

interface CatalogProps extends CatalogData {
  visible: boolean;
  blocked: boolean;
  ownedMap: Record<number, OwnedTuneInfo>;
  clientMode: ClientModeConfig;
  discountPct: number;
  onStock: () => void;
  onOpenLogParser: (initialText?: string) => void;
  onOpenRequest: (prefill: CustomRequestPrefill) => void;
  onBuy: (tune: FirmwareTuneDTO) => void;
  onInspect: (tune: FirmwareTuneDTO) => void;
  onOpenCalibrator: (calibratorId: number) => void;
  onDownloadOwned: (info: OwnedTuneInfo, tune: FirmwareTuneDTO) => void;
  onToast: (text: string, tone?: "ok" | "error") => void;
}

const examples = ["523456", "0281-031-482", "33U21", "04L906026EK", "P0420", "I765BH03"];
const PAGE_SIZE = 24;

const priceBuckets = {
  any: { label: "Цена", min: 0, max: Number.POSITIVE_INFINITY },
  under3: { label: "до 3 000 ₽", min: 0, max: 2999 },
  mid: { label: "3 000 – 6 000 ₽", min: 3000, max: 6000 },
  high: { label: "6 000 – 10 000 ₽", min: 6001, max: 10000 },
  top: { label: "от 10 000 ₽", min: 10001, max: Number.POSITIVE_INFINITY },
} as const;
type PriceBucket = keyof typeof priceBuckets;

const sortOptions = {
  default: "По умолчанию",
  priceAsc: "Сначала дешевле",
  priceDesc: "Сначала дороже",
  brand: "По марке",
} as const;
type Sort = keyof typeof sortOptions;

const viewOptions = {
  grid: "Карточки",
  list: "Список",
  stocks: "По стокам",
} as const;
type View = keyof typeof viewOptions;

function FilterSelect({ icon: Icon, label, title, value, disabled, onChange, children }: {
  icon: LucideIcon;
  label: string;
  title: string;
  value: string;
  disabled?: boolean;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <label className={styles.select} data-selected={Boolean(value)}>
      <Icon size={18} strokeWidth={1.7} aria-hidden="true" />
      <select
        aria-label={title}
        title={disabled ? "Сначала выберите марку" : title}
        value={value}
        disabled={disabled}
        onChange={(e) => { onChange(e.target.value); hapticSelection(); }}
      >
        <option value="">{label}</option>
        {children}
      </select>
      <ChevronDown size={15} aria-hidden="true" />
    </label>
  );
}

function groupLabel(kind: Suggestion["kind"]): string | null {
  if (kind === "dtc") return "Коды ошибок OBD-II";
  if (kind === "id") return "Идентификаторы";
  if (kind === "model") return "Модели";
  if (kind === "ecu") return "ЭБУ";
  return null;
}

// In the unfiltered overview, show one offer per make before repeating makes.
function overview(items: FirmwareTuneDTO[]) {
  const seen = new Map<number, number>();
  const rounds: FirmwareTuneDTO[][] = [];
  for (const item of items) {
    const position = seen.get(item.brandId) ?? 0;
    (rounds[position] ??= []).push(item);
    seen.set(item.brandId, position + 1);
  }
  return rounds.flat();
}

export function Catalog({
  initialTunes, initialBrands, initialEcus, initialTotals, visible, blocked,
  ownedMap, clientMode, discountPct,
  onStock, onOpenLogParser, onOpenRequest, onBuy, onInspect, onOpenCalibrator,
  onDownloadOwned, onToast,
}: CatalogProps) {
  const params = useSearchParams();
  const input = useRef<HTMLInputElement>(null);
  const tabStrip = useRef<HTMLDivElement>(null);

  const [query, setQuery] = useState(() => params.get("q") ?? "");
  const [brand, setBrand] = useState(() => params.get("brand") ?? "");
  const [model, setModel] = useState(() => params.get("model") ?? "");
  const [ecu, setEcu] = useState(() => params.get("ecu") ?? "");
  const [tag, setTag] = useState(() => params.get("tag") ?? "");
  const [price, setPrice] = useState<PriceBucket>(() => {
    const p = params.get("price") as PriceBucket | null;
    return p && p in priceBuckets ? p : "any";
  });
  const [sort, setSort] = useState<Sort>(() => {
    const s = params.get("sort") as Sort | null;
    return s && s in sortOptions ? s : "default";
  });
  const [view, setView] = useState<View>(() => {
    const v = params.get("view") as View | null;
    return v && v in viewOptions ? v : "grid";
  });
  const [favoritesOnly, setFavoritesOnly] = useState(() => params.get("fav") === "1");
  const [onlyMyTools, setOnlyMyTools] = useState(() => params.get("mytools") === "1");
  const [toolsOpen, setToolsOpen] = useState(false);

  // Hydration-safe localStorage stores
  const favorites = useStore(favStore);
  const presets = useStore(garageStore);
  const history = useStore(historyStore);
  const tools = useStore(myTools);
  const compareIds = useStore(compareStore);
  const notes = useStore(tuneNotes);

  const [inputFocused, setInputFocused] = useState(false);
  const [filterData, setFilterData] = useState<FilterData>({ brands: initialBrands, models: [], ecus: initialEcus });
  const [response, setResponse] = useState({ key: "", items: initialTunes, failed: false });
  const [retry, setRetry] = useState(0);
  const [suggest, setSuggest] = useState<{ open: boolean; index: number; items: Suggestion[] }>({ open: false, index: -1, items: [] });
  const [paging, setPaging] = useState({ key: "", count: PAGE_SIZE });

  useEffect(() => {
    const controller = new AbortController();
    const filter = new URLSearchParams();
    if (brand) filter.set("brandId", brand);
    if (model) filter.set("modelId", model);
    fetch(`/api/catalog/filters?${filter}`, { signal: controller.signal })
      .then(async (r) => {
        if (!r.ok) throw new Error();
        if (!controller.signal.aborted) setFilterData(await r.json());
      })
      .catch(() => {
        if (!controller.signal.aborted) onToast("Не удалось загрузить фильтры", "error");
      });
    return () => controller.abort();
  }, [brand, model, onToast]);

  const activeToolsFilter = onlyMyTools && tools.length > 0;
  const search = new URLSearchParams();
  if (query.trim()) search.set("q", query.trim());
  if (brand) search.set("brandId", brand);
  if (model) search.set("modelId", model);
  if (ecu) search.set("ecuId", ecu);
  if (tag) search.set("tag", tag);
  if (activeToolsFilter) search.set("tools", tools.join(","));
  if (favoritesOnly && favorites.length > 0) search.set("ids", favorites.join(","));
  const key = search.toString();
  const emptyFavorites = favoritesOnly && favorites.length === 0;
  const searching = !emptyFavorites && !!key && response.key !== key;
  const failed = !emptyFavorites && !!key && !searching && response.failed;

  useEffect(() => {
    if (emptyFavorites || !key) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/tunes/search?${key}`, { signal: controller.signal, cache: "no-store" });
        if (!res.ok) throw new Error();
        const data = await res.json();
        if (controller.signal.aborted) return;
        setResponse({ key, items: data.items, failed: false });
        if (query.trim()) historyStore.push(query);
      } catch {
        if (!controller.signal.aborted) setResponse({ key, items: [], failed: true });
      }
    }, query.trim() ? 180 : 0);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [key, emptyFavorites, query, retry]);

  // Keep the URL in sync so a finished selection can be shared with a colleague.
  useEffect(() => {
    const next = new URLSearchParams();
    if (query.trim()) next.set("q", query.trim());
    if (brand) next.set("brand", brand);
    if (model) next.set("model", model);
    if (ecu) next.set("ecu", ecu);
    if (tag) next.set("tag", tag);
    if (price !== "any") next.set("price", price);
    if (sort !== "default") next.set("sort", sort);
    if (view !== "grid") next.set("view", view);
    if (favoritesOnly) next.set("fav", "1");
    if (activeToolsFilter) next.set("mytools", "1");
    // Preserve ?tune= if a passport modal is open
    const currParams = new URLSearchParams(window.location.search);
    const openTune = currParams.get("tune");
    if (openTune) next.set("tune", openTune);
    const target = next.toString();
    const current = window.location.search.replace(/^\?/, "");
    if (target !== current) {
      window.history.replaceState(null, "", target ? `?${target}` : window.location.pathname);
    }
  }, [query, brand, model, ecu, tag, price, sort, view, favoritesOnly, activeToolsFilter]);

  // The stock matcher or log parser can jump directly into the catalog.
  useEffect(() => searchBus.subscribe((payload) => {
    setQuery(payload.query ?? "");
    setBrand(""); setModel(""); setEcu("");
    setTag(payload.tag ?? "");
    setPrice("any");
    setFavoritesOnly(false);
    setInputFocused(false);
    setSuggest((prev) => ({ ...prev, open: false, index: -1 }));
  }), []);

  const priceRange = priceBuckets[price];
  const items = useMemo(() => {
    const source = emptyFavorites ? [] : key ? response.items : initialTunes;
    const scoped = source.filter((item) => item.priceRub >= priceRange.min && item.priceRub <= priceRange.max);
    if (sort === "priceAsc") return [...scoped].sort((a, b) => a.priceRub - b.priceRub);
    if (sort === "priceDesc") return [...scoped].sort((a, b) => b.priceRub - a.priceRub);
    if (sort === "brand") {
      return [...scoped].sort((a, b) => a.brandName.localeCompare(b.brandName, "ru") || a.modelName.localeCompare(b.modelName, "ru"));
    }
    return key ? scoped : overview(scoped);
  }, [response.items, initialTunes, emptyFavorites, key, sort, priceRange]);

  const identity = `${key}|${sort}|${price}|${favoritesOnly}|${favorites.length}|${view}`;
  const shownCount = paging.key === identity ? paging.count : PAGE_SIZE;
  // In grouped-by-stock mode, keep sibling tunes intact (don't slice mid-stock)
  const shown = view === "stocks" ? items : items.slice(0, shownCount);
  const hidden = view === "stocks" ? 0 : items.length - shown.length;

  const suggestions = query.trim().length >= 2 ? suggest.items : [];
  const suggestionsOpen = suggest.open && inputFocused && suggestions.length > 0;
  const canSavePreset = Boolean(brand || model || ecu);
  const favoritesCount = favorites.length;
  const hasFilters = Boolean(key || sort !== "default" || price !== "any" || favoritesOnly || activeToolsFilter);
  const displayCount = searching ? "…" : (key || price !== "any" || favoritesOnly) ? items.length : initialTotals.tunes;

  useEffect(() => {
    if (!visible || blocked) return;
    function focus(e: KeyboardEvent) {
      if (
        e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement ||
        e.target instanceof HTMLTextAreaElement
      ) return;
      e.preventDefault();
      input.current?.focus();
      input.current?.select();
    }
    window.addEventListener("keydown", focus);
    return () => window.removeEventListener("keydown", focus);
  }, [visible, blocked]);

  // Typeahead: DTC codes + identifiers + models + ECUs + brands
  useEffect(() => {
    if (query.trim().length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/tunes/suggest?q=${encodeURIComponent(query.trim())}`, { signal: controller.signal });
        if (!res.ok) return;
        const data = await res.json();
        if (controller.signal.aborted) return;
        const next: Suggestion[] = [
          ...(data.dtc || []).map((row: { code: string; title: string; tag: string }): Suggestion => ({
            kind: "dtc", code: row.code, title: row.title, tag: row.tag,
          })),
          ...(data.identifiers || []).map((row: { swRaw: string; hwRaw: string; brandName: string; modelName: string; generation: string; ecuName: string }): Suggestion => ({
            kind: "id",
            value: row.swRaw,
            vehicle: catalogLabel(`${row.brandName} ${row.modelName} (${row.generation.split("•")[0]?.trim()})`),
            ecu: row.ecuName,
          })),
          ...(data.models || []).map((row: { id: number; brandId: number; brandName: string; name: string; generation: string }): Suggestion => ({
            kind: "model", id: row.id, brandId: row.brandId,
            value: `${row.name} — ${catalogLabel(row.generation)}`, hint: row.brandName,
          })),
          ...(data.ecus || []).map((row: { id: number; name: string; vendor: string }): Suggestion => ({
            kind: "ecu", id: row.id, value: row.name, hint: row.vendor,
          })),
          ...(data.brands || []).map((row: { id: number; name: string }): Suggestion => ({
            kind: "brand", id: row.id, value: row.name, hint: "марка",
          })),
        ];
        setSuggest({ open: true, index: -1, items: next });
      } catch {
        // Suggestions are optional; main search keeps working.
      }
    }, 160);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  function closeSuggest() {
    setSuggest((prev) => ({ ...prev, open: false, index: -1 }));
  }

  function applySuggestion(item: Suggestion) {
    closeSuggest();
    hapticSelection();
    if (item.kind === "dtc") {
      setQuery("");
      setTag(item.tag);
      setFavoritesOnly(false);
      onToast(`${item.code} → показаны решения ${item.tag}`);
      input.current?.blur();
      return;
    }
    if (item.kind === "id") {
      setQuery(item.value);
      setFavoritesOnly(false);
      input.current?.blur();
      return;
    }
    setQuery("");
    setFavoritesOnly(false);
    if (item.kind === "brand") {
      setBrand(String(item.id)); setModel(""); setEcu("");
    } else if (item.kind === "model") {
      setBrand(String(item.brandId)); setModel(String(item.id)); setEcu("");
    } else if (item.kind === "ecu") {
      setEcu(String(item.id));
    }
    input.current?.blur();
  }

  function onSearchPaste(e: ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData("text");
    if (!pasted) return;
    const isMultiline = /[\r\n]/.test(pasted.trim());
    const hasDtcWithText = pasted.trim().length > 10 && extractDtcCodes(pasted).length > 0;
    const isLongLog = pasted.trim().length > 48;
    if (isMultiline || hasDtcWithText || isLongLog) {
      e.preventDefault();
      closeSuggest();
      onOpenLogParser(pasted);
    }
  }

  function onSearchKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!suggestionsOpen) {
      if (e.key === "Escape") setQuery("");
      if (e.key === "Enter") e.currentTarget.blur();
      return;
    }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const delta = e.key === "ArrowDown" ? 1 : -1;
      setSuggest((prev) => ({ ...prev, index: (prev.index + delta + suggestions.length) % suggestions.length }));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const picked = suggestions[suggest.index] ?? suggestions[0];
      if (picked) applySuggestion(picked);
    } else if (e.key === "Escape") {
      closeSuggest();
    }
  }

  function reset() {
    setQuery(""); setBrand(""); setModel(""); setEcu(""); setTag(""); setPrice("any");
    setSort("default"); setFavoritesOnly(false); setOnlyMyTools(false);
    tabStrip.current?.scrollTo(0, 0);
    hapticSelection();
  }

  function toggleFavorite(tune: FirmwareTuneDTO) {
    const { ids, active } = favStore.toggle(tune.tuneId);
    hapticImpact("light");
    onToast(active ? "Убрано из избранного" : "Добавлено в избранное");
    if (favoritesOnly && ids.length === 0) setFavoritesOnly(false);
  }

  function toggleCompare(tune: FirmwareTuneDTO) {
    const res = compareStore.toggle(tune.tuneId);
    if (res.full) {
      onToast("Можно сравнить до 3 прошивок", "error");
    } else {
      hapticImpact("light");
      onToast(res.added ? "Добавлено в сравнение" : "Убрано из сравнения");
    }
  }

  function savePreset() {
    const brandName = filterData.brands.find((b) => String(b.id) === brand)?.name;
    const modelName = filterData.models.find((m) => String(m.id) === model);
    const ecuName = filterData.ecus.find((e) => String(e.id) === ecu)?.name;
    const generation = modelName ? catalogLabel((modelName.generation.split("•")[0] ?? "").trim()) : null;
    const parts = [brandName, modelName && generation ? `${modelName.name} (${generation})` : null, ecuName].filter(Boolean);
    if (parts.length === 0) return;
    garageStore.save({
      brandId: brand ? Number(brand) : undefined,
      modelId: model ? Number(model) : undefined,
      ecuId: ecu ? Number(ecu) : undefined,
      label: parts.join(" · "),
    });
    hapticImpact("light");
    onToast("Подбор сохранён в гараже");
  }

  function applyPreset(preset: GaragePreset) {
    setFavoritesOnly(false);
    setBrand(preset.brandId ? String(preset.brandId) : "");
    setModel(preset.modelId ? String(preset.modelId) : "");
    setEcu(preset.ecuId ? String(preset.ecuId) : "");
    setQuery("");
    hapticSelection();
  }

  if (!visible) return null;

  const isCustomTag = Boolean(tag && !(QUICK_FILTER_TAGS as readonly string[]).includes(tag));

  return (
    <>
      <section className={`${styles.workbench} fv-panel`} aria-labelledby="catalog-title">
        <div className={styles.workbenchHead}>
          <div className={styles.workbenchTitleRow}>
            <h1 id="catalog-title" className={styles.workbenchTitle}>
              База калибровок ЭБУ
            </h1>
            <div className={styles.workbenchStats}>
              <span>{initialTotals.tunes} прошивок</span>
              <span className={styles.dot}>·</span>
              <span>{initialTotals.stocks} стоков</span>
              <span className={styles.dot}>·</span>
              <span>{initialTotals.brands} марок</span>
              <span className={styles.dot}>·</span>
              <span>{initialEcus.length} ЭБУ</span>
            </div>
          </div>
          <div className={styles.zeroNote}>
            <Check size={12} className="text-[var(--fv-ok-text)]" />
            <span>Контроль нулей между картами (WinOLS)</span>
          </div>
        </div>

        <div className={styles.searchSection}>
          <div className={styles.search}>
            <div
              className={styles.searchWrap}
              onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) closeSuggest(); }}
            >
              <div className={styles.input}>
                <Search size={18} aria-hidden="true" />
                  <input
                    ref={input}
                    type="text"
                    inputMode="search"
                    autoComplete="off"
                    spellCheck={false}
                    role="combobox"
                    aria-expanded={suggestionsOpen}
                    aria-autocomplete="list"
                    aria-controls="catalog-suggestions"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setSuggest((prev) => ({ ...prev, open: true }));
                    }}
                    onPaste={onSearchPaste}
                    onFocus={() => {
                      setInputFocused(true);
                      if (query.trim().length >= 2) setSuggest((prev) => ({ ...prev, open: true }));
                    }}
                    onBlur={() => setInputFocused(false)}
                    onKeyDown={onSearchKeyDown}
                    placeholder="SW, HW, модель, ЭБУ или DTC"
                    aria-label="Поиск по SW, HW, марке, ЭБУ или DTC"
                  />
                  {searching ? <Loader2 size={17} className="animate-spin" /> : query ? (
                    <button type="button" aria-label="Очистить поиск" onClick={() => { setQuery(""); input.current?.focus(); }}>
                      <X size={17} />
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        className={styles.logBtn}
                        onClick={() => { hapticImpact("light"); onOpenLogParser(); }}
                        title="Вставить лог PCMflash / BitBox, ошибки DTC или список софтов"
                        aria-label="Разбор лога или списка софтов"
                      >
                        <FileText size={15} />
                        <span>Лог / DTC</span>
                      </button>
                      <kbd aria-hidden="true">/</kbd>
                    </>
                  )}
                </div>
                {suggestionsOpen && (
                  <ul className={styles.suggestions} id="catalog-suggestions" role="listbox">
                    {suggestions.map((item, index) => {
                      const label = groupLabel(item.kind);
                      const previous = index > 0 ? groupLabel(suggestions[index - 1].kind) : null;
                      const itemKey =
                        item.kind === "dtc" ? `dtc-${item.code}` : `${item.kind}-${item.value}-${index}`;
                      return (
                        <li key={itemKey} role="option" aria-selected={index === suggest.index}>
                          {label && label !== previous && <span className={styles.groupLabel}>{label}</span>}
                          <button
                            type="button"
                            tabIndex={-1}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => applySuggestion(item)}
                            onMouseEnter={() => setSuggest((prev) => ({ ...prev, index }))}
                          >
                            {item.kind === "dtc" ? (
                              <>
                                <span className={styles.suggestValue}>
                                  <strong className={styles.dtcCode}>{item.code}</strong> {item.title}
                                </span>
                                <span className={styles.suggestDtcTag}>{item.tag}</span>
                              </>
                            ) : item.kind === "id" ? (
                              <>
                                <span className={styles.suggestValue}>{item.value}</span>
                                <span className={styles.suggestHint}>{item.vehicle} · {item.ecu}</span>
                              </>
                            ) : (
                              <>
                                <span className={styles.suggestValue}>{item.value}</span>
                                <span className={styles.suggestHint}>{item.hint}</span>
                              </>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
              <button type="button" onClick={onStock} className="fv-primary">
                <Upload size={17} strokeWidth={2} aria-hidden="true" /> Подобрать по стоку (.bin)
              </button>
            </div>
            <div className={styles.examples}>
              {inputFocused && history.length > 0 ? (
                <>
                  <span className={styles.historyLabel}><Clock size={13} aria-hidden="true" /> Недавние:</span>
                  {history.slice(0, 4).map((item) => (
                    <button key={item} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { setQuery(item); hapticSelection(); }}>
                      {item}
                    </button>
                  ))}
                  <button
                    type="button" className={styles.clearHistory}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => { historyStore.clear(); onToast("История поиска очищена"); }}
                  >
                    очистить
                  </button>
                </>
              ) : (
                <>
                  <span>Например:</span>
                  {examples.map((example) => (
                    <button
                      key={example}
                      type="button"
                      onClick={() => {
                        if (example === "P0420") {
                          setQuery(""); setTag("Euro-2"); setFavoritesOnly(false);
                          onToast("P0420 → показаны решения Euro-2");
                        } else {
                          setQuery(example);
                        }
                        hapticSelection();
                      }}
                    >
                      {example}
                    </button>
                  ))}
                </>
              )}
            </div>
        </div>

        <div className={styles.filters} role="group" aria-label="Фильтры каталога">
          <FilterSelect
            icon={CarFront} label="Марка авто" title="Марка автомобиля" value={brand}
            onChange={(value) => { setBrand(value); setModel(""); setEcu(""); }}
          >
            {filterData.brands.map((b) => <option key={b.id} value={b.id}>{b.name} ({b.tunesCount})</option>)}
          </FilterSelect>
          <FilterSelect
            icon={Layers} label="Модель и двигатель" title="Модель, поколение и двигатель" value={model}
            onChange={(value) => { setModel(value); setEcu(""); }} disabled={!brand}
          >
            {filterData.models.map((m) => (
              <option key={m.id} value={m.id}>{m.name} — {catalogLabel(m.generation)} ({m.tunesCount})</option>
            ))}
          </FilterSelect>
          <FilterSelect icon={Cpu} label="Тип ЭБУ" title="Тип ЭБУ" value={ecu} onChange={setEcu}>
            {filterData.ecus.map((e) => <option key={e.id} value={e.id}>{e.name} ({e.tunesCount})</option>)}
          </FilterSelect>
          <div className={styles.filterTail}>
            <button
              type="button"
              className={styles.toolsBtn}
              data-active={activeToolsFilter || toolsOpen || undefined}
              aria-expanded={toolsOpen}
              onClick={() => { setToolsOpen((v) => !v); hapticSelection(); }}
              title="Мой арсенал загрузчиков"
            >
              <Wrench size={15} />
              <span>Загрузчики</span>
              {tools.length > 0 && <em>{tools.length}</em>}
            </button>
            <button
              type="button" disabled={!hasFilters}
              onClick={reset} className={styles.reset} aria-label="Сбросить фильтры"
              title="Сбросить фильтры"
            >
              <RotateCcw size={15} />
              <span>Сбросить</span>
            </button>
          </div>
        </div>

        {toolsOpen && (
          <div className={styles.toolsDrawer} role="region" aria-label="Мой арсенал загрузчиков">
            <div className={styles.toolsHead}>
              <span>Отметьте ваше оборудование — подсветим совместимость в паспорте ЭБУ</span>
              <label className={styles.toolsToggle}>
                <input
                  type="checkbox"
                  checked={onlyMyTools}
                  disabled={tools.length === 0}
                  onChange={(e) => { setOnlyMyTools(e.target.checked); hapticSelection(); }}
                />
                <span>Только под мои</span>
              </label>
            </div>
            <div className={styles.toolsList}>
              {FLASHER_TOOLS.map((tool) => {
                const active = tools.includes(tool);
                return (
                  <button
                    key={tool}
                    type="button"
                    aria-pressed={active}
                    className={styles.toolChip}
                    onClick={() => {
                      const next = myTools.toggle(tool);
                      if (next.length === 0) setOnlyMyTools(false);
                      hapticSelection();
                    }}
                  >
                    {active && <Check size={12} />}
                    {tool}
                  </button>
                );
              })}
              {tools.length > 0 && (
                <button
                  type="button"
                  className={styles.clearHistory}
                  onClick={() => { myTools.clear(); setOnlyMyTools(false); }}
                >
                  очистить
                </button>
              )}
            </div>
          </div>
        )}

        {(presets.length > 0 || canSavePreset) && (
          <div className={styles.garage} aria-label="Сохранённые подборы">
            <BookmarkPlus size={15} aria-hidden="true" />
            <span className={styles.garageLabel}>Гараж:</span>
            {presets.map((preset) => (
              <span key={preset.key} className={styles.garageChip}>
                <button type="button" onClick={() => applyPreset(preset)} title="Применить подбор">
                  {preset.label}
                </button>
                <button
                  type="button" aria-label={`Удалить подбор ${preset.label}`}
                  onClick={() => { garageStore.remove(preset.key); hapticImpact("light"); }}
                >
                  <X size={12} />
                </button>
              </span>
            ))}
            {canSavePreset && presets.length < 6 && (
              <button type="button" className={styles.savePreset} onClick={savePreset}>
                Сохранить в гараж
              </button>
            )}
          </div>
        )}
      </section>

      <section aria-label="Прошивки" aria-busy={searching}>
        <div className={styles.toolbar}>
          <div className={`${styles.tags} no-scrollbar`} ref={tabStrip} role="group" aria-label="Модификации">
            {["", ...QUICK_FILTER_TAGS].map((name) => {
              const pressed = !favoritesOnly && tag === name;
              return (
                <button
                  type="button" key={name || "all"} aria-pressed={pressed}
                  onClick={(event) => {
                    setTag(tag === name && !favoritesOnly ? "" : name);
                    setFavoritesOnly(false);
                    hapticSelection();
                    event.currentTarget.scrollIntoView({ block: "nearest", inline: "nearest" });
                  }}
                >
                  {name || <span>Все<span className={styles.fullLabel}> прошивки</span></span>}
                  {pressed && <span className={styles.total} aria-live="polite">{displayCount}</span>}
                </button>
              );
            })}
            {isCustomTag && (
              <button
                type="button" aria-pressed={!favoritesOnly}
                onClick={() => setTag("")}
              >
                {tag} <span className={styles.total}>{displayCount}</span>
              </button>
            )}
            <button
              type="button"
              aria-pressed={favoritesOnly}
              data-fav="true"
              onClick={() => {
                setFavoritesOnly((prev) => !prev);
                hapticSelection();
              }}
              title="Показать только избранные прошивки"
            >
              <Star size={14} aria-hidden="true" fill={favoritesOnly ? "currentColor" : "none"} />
              <span className={styles.favLabel}>Избранное</span>
              {favoritesCount > 0 && <span className={styles.total}>{favoritesCount}</span>}
            </button>
            <label className={styles.more}>
              Ещё <ChevronDown size={14} />
              <select
                aria-label="Выбрать модификацию"
                value={favoritesOnly ? "__fav__" : tag}
                onChange={(event) => {
                  const v = event.target.value;
                  if (v === "__fav__") {
                    setFavoritesOnly(true);
                  } else {
                    setTag(v);
                    setFavoritesOnly(false);
                  }
                  hapticSelection();
                }}
              >
                <option value="">Все прошивки</option>
                {QUICK_FILTER_TAGS.map((name) => <option key={name} value={name}>{name}</option>)}
                <option value="__fav__">Избранное ({favoritesCount})</option>
              </select>
            </label>
          </div>

          <div className={styles.actions}>
            <label className={styles.sort} data-active={price !== "any" || undefined} title="Диапазон цены">
              <RussianRuble size={15} aria-hidden="true" />
              <span>{priceBuckets[price].label}</span>
              <ChevronDown size={13} aria-hidden="true" />
              <select aria-label="Диапазон цены" value={price} onChange={(e) => setPrice(e.target.value as PriceBucket)}>
                {Object.entries(priceBuckets).map(([id, bucket]) => <option key={id} value={id}>{bucket.label}</option>)}
              </select>
            </label>
            <label className={styles.sort} data-active={sort !== "default" || undefined} title="Сортировка">
              <ArrowDownWideNarrow size={16} aria-hidden="true" />
              <span>{sortOptions[sort]}</span>
              <ChevronDown size={13} aria-hidden="true" />
              <select aria-label="Сортировка" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                {Object.entries(sortOptions).map(([id, text]) => <option key={id} value={id}>{text}</option>)}
              </select>
            </label>
            <div className={styles.views} role="group" aria-label="Вид каталога">
              {(Object.keys(viewOptions) as View[]).map((id) => (
                <button
                  type="button" key={id} aria-label={viewOptions[id]} title={viewOptions[id]}
                  aria-pressed={view === id} onClick={() => { setView(id); hapticSelection(); }}
                >
                  {id === "grid" ? <LayoutGrid size={17} /> : id === "list" ? <List size={19} /> : <Layers2 size={17} />}
                </button>
              ))}
            </div>
          </div>
        </div>

        {failed ? (
          <div className="fv-panel px-5 py-12 text-center space-y-4" role="alert">
            <p>Не удалось загрузить прошивки. Проверьте соединение.</p>
            <button className="fv-secondary" type="button" onClick={() => setRetry((n) => n + 1)}>Повторить</button>
          </div>
        ) : emptyFavorites ? (
          <div className="fv-panel flex flex-col items-center gap-3 py-10 sm:py-14 px-5 text-center">
            <Star className="fv-muted mb-1" size={30} strokeWidth={1.5} />
            <h2 className="text-lg font-semibold">В избранном пока пусто</h2>
            <p className="text-sm fv-muted max-w-md">Отметьте звёздочкой прошивки, к которым возвращаетесь, — они останутся под рукой.</p>
          </div>
        ) : shown.length ? (
          <>
            <FirmwareGrid
              items={shown}
              view={view}
              onBuy={onBuy}
              onInspect={onInspect}
              onCopyToast={onToast}
              onDownloadOwned={onDownloadOwned}
              onOpenCalibrator={onOpenCalibrator}
              favorites={favorites}
              onToggleFavorite={toggleFavorite}
              compareIds={compareIds}
              onToggleCompare={toggleCompare}
              notes={notes}
              ownedMap={ownedMap}
              clientMode={clientMode}
              discountPct={discountPct}
            />
            {hidden > 0 && (
              <div className={styles.showMore}>
                <span className="fv-muted text-xs">Показано {shown.length} из {items.length}</span>
                <button
                  type="button" className="fv-secondary"
                  onClick={() => { setPaging({ key: identity, count: shownCount + PAGE_SIZE }); hapticImpact("light"); }}
                >
                  Показать ещё {Math.min(PAGE_SIZE, hidden)}
                </button>
              </div>
            )}
          </>
        ) : !searching && (
          <div className="fv-panel flex flex-col items-center gap-3 py-10 sm:py-14 px-5 text-center">
            <FileSearch className="fv-muted mb-1" size={32} strokeWidth={1.5} />
            <h2 className="text-lg font-semibold max-w-lg">К сожалению, готового решения для этого софта пока нет в базе</h2>
            <p className="text-sm fv-muted">Проверьте стоковый файл, разберите лог загрузчика или оставьте бесплатный запрос.</p>
            <div className="mt-3 flex flex-wrap items-center justify-center gap-3">
              <button type="button" className="fv-primary" onClick={() => onOpenRequest({ swQuery: query.trim() })}>
                <Send size={16} />Отправить сток в запрос
              </button>
              <button type="button" onClick={onStock} className="fv-secondary"><Upload size={16} />Загрузить сток (.bin)</button>
            </div>
          </div>
        )}
      </section>
    </>
  );
}
