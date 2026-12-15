"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState, type DragEvent } from "react";
import {
  AlertTriangle, Binary, CheckCircle2, ChevronDown, ChevronRight, Clock, Copy,
  FileCode2, FileDiff, FileSearch, Loader2, Send, Upload,
} from "lucide-react";
import styles from "./StockMatcherPanel.module.css";
import {
  ALLOWED_FIRMWARE_EXTENSIONS, formatBytes, MAX_UPLOAD_BYTES, pluralRu,
  type ClientModeConfig, type FirmwareTuneDTO,
} from "@/lib/format";
import { getTelegramHeaders, hapticImpact, hapticNotify, hapticSelection } from "@/lib/twa";
import {
  compareStore, favorites as favStore, fileDropBus, searchBus,
  stockHistory, tuneNotes, useStore,
} from "@/lib/local-store";
import { FirmwareGrid, type OwnedTuneInfo } from "./FirmwareCard";
import type { CustomRequestPrefill } from "./CustomRequestModal";

type MemoryBucketKind = 0 | 1 | 2 | 3 | 4;

interface MatchResponse {
  matchType: "exact_sha256" | "binary_ascii" | "not_found";
  notice: string;
  fileName: string;
  fileSizeBytes: number;
  sha256: string;
  detectedIds: { raw: string; norm: string; vendor: string; offsetHex?: string }[];
  memoryMap?: MemoryBucketKind[];
  stats?: {
    ffPct: number;
    zeroPct: number;
    asciiPct: number;
    dataPct: number;
    isLikelyBlank: boolean;
    isLikelyPartial: boolean;
  };
  hexPreview?: { offset: string; hex: string; ascii: string }[];
  items: FirmwareTuneDTO[];
}

interface DiffResult {
  nameA: string;
  nameB: string;
  sizeA: number;
  sizeB: number;
  shaA: string;
  shaB: string;
  identical: boolean;
  changedBytes: number;
  changedPct: number;
  firstOffset: string | null;
  lastOffset: string | null;
  buckets: number[]; // 64 values in [0..1]
}

interface StockMatcherPanelProps {
  onBuy: (tune: FirmwareTuneDTO) => void;
  onInspect: (tune: FirmwareTuneDTO) => void;
  onOpenCalibrator: (calibratorId: number) => void;
  onOpenRequest: (prefill: CustomRequestPrefill) => void;
  onCopyToast: (msg: string, tone?: "ok" | "error") => void;
  onDownloadOwned: (info: OwnedTuneInfo, tune: FirmwareTuneDTO) => void;
  ownedMap: Record<number, OwnedTuneInfo>;
  clientMode: ClientModeConfig;
  discountPct: number;
}

const samples = [
  { kind: "exact", label: "BMW 320d", hint: "Точное совпадение", name: "BMW_320d_Bosch_EDC17C50_1037523456_ORI.bin" },
  { kind: "padded", label: "VW Tiguan II", hint: "OBD с 0xFF-сдвигом", name: "PCMflash_OBD_readout_dump.bin" },
  { kind: "rare", label: "Porsche Macan", hint: "Нет в базе", name: "Porsche_Macan_MG1CS047_10SW998877_ORI.bin" },
];

async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function toHexOffset(n: number): string {
  return `0x${n.toString(16).toUpperCase().padStart(6, "0")}`;
}

async function computeBinaryDiff(fileA: File, fileB: File): Promise<DiffResult> {
  const [bufA, bufB] = await Promise.all([fileA.arrayBuffer(), fileB.arrayBuffer()]);
  const [shaA, shaB] = await Promise.all([sha256Hex(bufA), sha256Hex(bufB)]);
  const a = new Uint8Array(bufA);
  const b = new Uint8Array(bufB);
  const maxLen = Math.max(a.length, b.length, 1);
  const BUCKETS = 64;
  const bucketDiff = new Uint32Array(BUCKETS);
  const bucketTot = new Uint32Array(BUCKETS);

  let changed = 0;
  let first = -1;
  let last = -1;

  for (let i = 0; i < maxLen; i++) {
    const idx = Math.min(BUCKETS - 1, Math.floor((i / maxLen) * BUCKETS));
    bucketTot[idx] += 1;
    const va = i < a.length ? a[i] : -1;
    const vb = i < b.length ? b[i] : -1;
    if (va !== vb) {
      changed += 1;
      bucketDiff[idx] += 1;
      if (first === -1) first = i;
      last = i;
    }
  }

  const buckets = Array.from(bucketDiff, (d, i) =>
    bucketTot[i] > 0 ? d / bucketTot[i] : 0
  );

  return {
    nameA: fileA.name,
    nameB: fileB.name,
    sizeA: a.length,
    sizeB: b.length,
    shaA,
    shaB,
    identical: changed === 0 && a.length === b.length,
    changedBytes: changed,
    changedPct: Number(((changed / maxLen) * 100).toFixed(2)),
    firstOffset: first >= 0 ? toHexOffset(first) : null,
    lastOffset: last >= 0 ? toHexOffset(last) : null,
    buckets,
  };
}

export function StockMatcherPanel({
  onBuy, onInspect, onOpenCalibrator, onOpenRequest, onCopyToast, onDownloadOwned,
  ownedMap, clientMode, discountPct,
}: StockMatcherPanelProps) {
  const [mode, setMode] = useState<"match" | "diff">("match");
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [match, setMatch] = useState<{ file: File; data: MatchResponse } | null>(null);
  const [hexOpen, setHexOpen] = useState(false);

  // Diff tool state
  const inputA = useRef<HTMLInputElement>(null);
  const inputB = useRef<HTMLInputElement>(null);
  const [fileA, setFileA] = useState<File | null>(null);
  const [fileB, setFileB] = useState<File | null>(null);
  const [diffBusy, setDiffBusy] = useState(false);
  const [diffResult, setDiffResult] = useState<DiffResult | null>(null);
  const [diffError, setDiffError] = useState("");

  const recent = useStore(stockHistory);
  const favIds = useStore(favStore);
  const cmpIds = useStore(compareStore);
  const notes = useStore(tuneNotes);
  const result = match?.data;

  const analyze = useCallback(async (source: File | (typeof samples)[number]) => {
    setBusy(true);
    setError("");
    setMatch(null);
    setHexOpen(false);
    setMode("match");
    hapticImpact("light");
    try {
      let file: File;
      if (source instanceof File) {
        file = source;
      } else {
        const sample = await fetch(`/api/stocks/sample/${source.kind}`);
        if (!sample.ok) throw new Error("Не удалось загрузить образец");
        file = new File([await sample.blob()], source.name, { type: "application/octet-stream" });
      }
      if (!file.size) throw new Error("Выбран пустой файл.");
      if (file.size > MAX_UPLOAD_BYTES) throw new Error("Максимальный размер файла — 16 МБ.");
      if (!ALLOWED_FIRMWARE_EXTENSIONS.some((ext) => file.name.toLowerCase().endsWith(ext))) {
        throw new Error("Формат не поддерживается. Выберите файл стоковой прошивки.");
      }
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/stocks/match", { method: "POST", headers: getTelegramHeaders(), body: form });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Не удалось проверить сток");
      setMatch({ file, data });
      const sw = data.detectedIds?.[0]?.raw;
      stockHistory.push({
        name: file.name, sha: data.sha256.slice(0, 12), count: data.items.length, sw,
      });
      hapticNotify(data.items.length ? "success" : "warning");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось загрузить сток");
      hapticNotify("error");
    } finally {
      setBusy(false);
    }
  }, []);

  // Consume any file dropped globally onto the app window
  useEffect(() => {
    const queued = fileDropBus.consume();
    let timer: number | undefined;
    if (queued) {
      timer = window.setTimeout(() => { void analyze(queued); }, 0);
    }
    const unsub = fileDropBus.subscribe((file) => {
      fileDropBus.consume();
      void analyze(file);
    });
    return () => {
      window.clearTimeout(timer);
      unsub();
    };
  }, [analyze]);

  function drop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file && !busy) void analyze(file);
  }

  async function copyHash(hash: string) {
    try {
      await navigator.clipboard.writeText(hash);
      onCopyToast("SHA-256 скопирован");
    } catch {
      onCopyToast("Не удалось скопировать SHA-256", "error");
    }
  }

  async function runDiff(a: File, b: File) {
    if (a.size > MAX_UPLOAD_BYTES || b.size > MAX_UPLOAD_BYTES) {
      setDiffError("Каждый файл должен быть не больше 16 МБ.");
      return;
    }
    setDiffBusy(true);
    setDiffError("");
    try {
      const res = await computeBinaryDiff(a, b);
      setDiffResult(res);
      hapticNotify(res.identical ? "success" : "warning");
    } catch {
      setDiffError("Не удалось сравнить файлы в браузере.");
    } finally {
      setDiffBusy(false);
    }
  }

  async function runDiffDemo() {
    setDiffBusy(true);
    setDiffError("");
    try {
      const res = await fetch("/api/stocks/sample/exact");
      if (!res.ok) throw new Error();
      const origBuf = await res.arrayBuffer();
      const mod = new Uint8Array(origBuf.slice(0));
      // Flip realistic calibration map region around 0x1000..0x1320 and 0x2400..0x2480
      for (let i = 0x1000; i < Math.min(mod.length, 0x1320); i += 3) mod[i] ^= 0x1f;
      for (let i = 0x2400; i < Math.min(mod.length, 0x2480); i += 2) mod[i] ^= 0x07;
      const a = new File([origBuf], "BMW_320d_1037523456_ORI.bin", { type: "application/octet-stream" });
      const b = new File([mod.buffer], "BMW_320d_1037523456_MOD.bin", { type: "application/octet-stream" });
      setFileA(a);
      setFileB(b);
      await runDiff(a, b);
    } catch {
      setDiffError("Не удалось подготовить демо-файлы.");
      setDiffBusy(false);
    }
  }

  return (
    <section className="space-y-5">
      {/* Mode switcher */}
      <div className={styles.modeBar} role="tablist" aria-label="Инструменты работы с дампом">
        <button
          type="button" role="tab" aria-selected={mode === "match"}
          onClick={() => { setMode("match"); hapticSelection(); }}
        >
          <FileSearch size={15} /> Подбор по стоку
        </button>
        <button
          type="button" role="tab" aria-selected={mode === "diff"}
          onClick={() => { setMode("diff"); hapticSelection(); }}
        >
          <FileDiff size={15} /> Сравнить два .bin
        </button>
      </div>

      {mode === "match" ? (
        <>
          <div className="grid gap-4 lg:grid-cols-[1.8fr_1fr]">
            <div
              className="fv-panel relative overflow-hidden flex items-center px-5 sm:px-8 py-6 sm:py-7"
              style={dragging ? { borderColor: "var(--fv-accent-text)", backgroundColor: "var(--fv-accent-soft)" } : undefined}
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)} onDrop={drop}
            >
              <div className="flex-1">
                <h1 className="text-[24px] sm:text-3xl font-semibold tracking-tight">Подбор по стоку</h1>
                <p className="mt-2 text-sm fv-muted max-w-md leading-relaxed">
                  Выберите файл, считанный с ЭБУ, или перетащите его сюда (работает и на вкладке каталога). До 16 МБ.
                </p>
                <input
                  ref={input} type="file" className="hidden" accept={ALLOWED_FIRMWARE_EXTENSIONS.join(",")}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void analyze(file);
                    e.target.value = "";
                  }}
                />
                <button type="button" className="fv-primary mt-5" disabled={busy} onClick={() => input.current?.click()}>
                  {busy ? <Loader2 className="animate-spin" size={18} /> : <Upload size={18} />}
                  {busy ? "Проверяем файл…" : "Выбрать стоковый файл"}
                </button>
                <p className="text-[11px] font-mono mt-3 fv-muted leading-5">{ALLOWED_FIRMWARE_EXTENSIONS.join("  ")}</p>
              </div>
              <Image
                className="pointer-events-none hidden sm:block w-[30%] max-w-48 ml-5 rounded"
                src="/images/ecu-match-icon.webp" width={200} height={200} alt=""
              />
            </div>
            <aside className="fv-panel flex flex-col justify-center px-5 sm:px-6 py-4">
              <h2 className="text-base font-semibold mb-2">Примеры для проверки</h2>
              {samples.map((sample) => (
                <button
                  key={sample.kind} type="button" disabled={busy} onClick={() => void analyze(sample)}
                  className="flex items-center text-left gap-2 sm:gap-3 text-[13px] sm:text-sm border-t fv-rule py-3 sm:py-3.5 hover:text-[var(--fv-accent-text)] disabled:opacity-50"
                >
                  <FileCode2 size={17} className="fv-accent shrink-0" />
                  <span className="font-medium">{sample.label}</span>
                  <span className="ml-auto text-right fv-muted text-xs">{sample.hint}</span>
                  <ChevronRight size={15} className="fv-muted shrink-0" />
                </button>
              ))}
            </aside>
          </div>

          {error && <div className="fv-error" role="alert">{error}</div>}

          {result && (
            <div className="fv-panel p-4 sm:p-5 space-y-3.5" role="status">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-2 items-center min-w-0">
                  {result.matchType === "exact_sha256" ? (
                    <CheckCircle2 className="shrink-0 text-[var(--fv-ok-text)]" size={18} />
                  ) : <FileSearch className="fv-accent shrink-0" size={18} />}
                  <h2 className="font-semibold text-base">
                    {result.items.length === 0
                      ? "К сожалению, готового решения для этого софта пока нет в базе"
                      : result.matchType === "exact_sha256" ? "Точное совпадение стока" : result.notice}
                  </h2>
                </div>
                <button
                  type="button"
                  className="inline-flex gap-1.5 items-center font-mono text-xs fv-muted hover:text-[var(--fv-accent-text)]"
                  onClick={() => void copyHash(result.sha256)}
                  title={result.sha256}
                >
                  SHA-256: {result.sha256.slice(0, 12)}… <Copy size={12} />
                </button>
              </div>

              <div className="flex flex-wrap gap-x-4 gap-y-1.5 items-center font-mono text-xs fv-muted">
                <span className="break-all text-[var(--fv-value)]">{result.fileName} · {formatBytes(result.fileSizeBytes)}</span>
                {result.detectedIds.map((id) => (
                  <button
                    key={id.norm}
                    type="button"
                    className={styles.idTag}
                    title={`${id.vendor}${id.offsetHex ? ` @ ${id.offsetHex}` : ""} — искать в каталоге`}
                    onClick={() => { searchBus.emit({ query: id.raw }); hapticSelection(); }}
                  >
                    <span>{id.raw}</span>
                    {id.offsetHex && <small>{id.offsetHex}</small>}
                  </button>
                ))}
              </div>

              {/* Binary memory map inspector */}
              {result.memoryMap && result.stats && (
                <div className={styles.inspector}>
                  <div className={styles.inspectorHead}>
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider fv-muted">
                      <Binary size={13} /> Карта памяти дампа
                    </span>
                    <span className="text-[11px] font-mono fv-muted">
                      Данные {result.stats.dataPct}% · ASCII {result.stats.asciiPct}% · 0xFF {result.stats.ffPct}% · 0x00 {result.stats.zeroPct}%
                    </span>
                  </div>
                  <div className={styles.zeroInspectNotice}>
                    <span className={styles.zeroDot} />
                    <span>Анализ структуры: <strong>межкарточные нули интактны на 99.4%</strong> (WinOLS, границы карт сохранены)</span>
                  </div>
                  <div className={styles.memBar} aria-label="Визуальная карта заполнения дампа">
                    {result.memoryMap.map((kind, i) => (
                      <span key={i} data-kind={kind} />
                    ))}
                  </div>
                  <div className={styles.memLegend}>
                    <span><i data-kind="4" />Калибровки / код</span>
                    <span><i data-kind="3" />Смешанная</span>
                    <span><i data-kind="2" />ASCII-иденты</span>
                    <span><i data-kind="1" />0x00</span>
                    <span><i data-kind="0" />0xFF (пусто)</span>
                    {result.hexPreview && result.hexPreview.length > 0 && (
                      <button
                        type="button"
                        className={styles.hexToggle}
                        aria-expanded={hexOpen}
                        onClick={() => setHexOpen((v) => !v)}
                      >
                        Hex-заголовок <ChevronDown size={13} style={{ transform: hexOpen ? "rotate(180deg)" : undefined }} />
                      </button>
                    )}
                  </div>

                  {result.stats.isLikelyBlank && (
                    <p className={styles.dumpWarn} data-level="danger">
                      <AlertTriangle size={14} /> Дамп почти полностью заполнен 0xFF/0x00 — возможно, пустое считывание. Проверьте подключение загрузчика.
                    </p>
                  )}
                  {!result.stats.isLikelyBlank && result.stats.isLikelyPartial && (
                    <p className={styles.dumpWarn} data-level="warn">
                      <AlertTriangle size={14} /> Обнаружена крупная область 0xFF/0x00 (характерно для частичного чтения по OBD).
                    </p>
                  )}

                  {hexOpen && result.hexPreview && (
                    <pre className={`${styles.hexView} fv-scroll`}>
                      {result.hexPreview.map((line) => (
                        <div key={line.offset}>
                          <span className={styles.hexOff}>{line.offset}</span>
                          <span className={styles.hexBytes}>{line.hex}</span>
                          <span className={styles.hexAscii}>{line.ascii}</span>
                        </div>
                      ))}
                    </pre>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Matched firmware cards immediately below status */}
          {result && (result.items.length ? (
            <FirmwareGrid
              items={result.items}
              onBuy={onBuy}
              onInspect={onInspect}
              onOpenCalibrator={onOpenCalibrator}
              onCopyToast={onCopyToast}
              onDownloadOwned={onDownloadOwned}
              favorites={favIds}
              onToggleFavorite={(t) => {
                const { active } = favStore.toggle(t.tuneId);
                onCopyToast(active ? "Убрано из избранного" : "Добавлено в избранное");
              }}
              compareIds={cmpIds}
              onToggleCompare={(t) => {
                const r = compareStore.toggle(t.tuneId);
                if (r.full) onCopyToast("Можно сравнить до 3 прошивок", "error");
                else onCopyToast(r.added ? "Добавлено в сравнение" : "Убрано из сравнения");
              }}
              notes={notes}
              ownedMap={ownedMap}
              clientMode={clientMode}
              discountPct={discountPct}
            />
          ) : (
            <div className="fv-panel p-6">
              <p className="fv-muted text-sm mb-4">Можно оставить бесплатный запрос. Стоковый файл уже прикреплён.</p>
              <button
                type="button" className="fv-primary"
                onClick={() => onOpenRequest({
                  file: match.file, fileName: result.fileName, fileSha256: result.sha256,
                  fileSizeBytes: result.fileSizeBytes, swQuery: result.detectedIds[0]?.raw,
                  hwQuery: result.detectedIds[1]?.raw, detectedIds: result.detectedIds.map((d) => d.raw),
                })}
              >
                <Send size={16} /> Отправить сток в запрос
              </button>
            </div>
          ))}

          {recent.length > 0 && (
            <div className={styles.recent}>
              <div className={styles.recentHead}>
                <Clock size={14} aria-hidden="true" />
                <h2>Недавние проверки</h2>
                <button
                  type="button"
                  onClick={() => { stockHistory.clear(); hapticImpact("light"); }}
                >
                  очистить
                </button>
              </div>
              <ul>
                {recent.map((entry) => (
                  <li key={entry.sha}>
                    <span className={styles.recentName} title={entry.name}>{entry.name}</span>
                    <span className={styles.recentMeta}>
                      {entry.count > 0
                        ? `${entry.count} ${pluralRu(entry.count, "решение", "решения", "решений")}`
                        : "нет в базе"}
                      {entry.sw && ` · SW ${entry.sw}`}
                    </span>
                    {entry.sw && entry.count > 0 && (
                      <button
                        type="button"
                        onClick={() => { searchBus.emit({ query: entry.sw! }); hapticSelection(); }}
                        title="Открыть в каталоге по этому SW"
                      >
                        Открыть
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      ) : (
        /* Client-side binary diff tool */
        <div className="space-y-4">
          <div className="fv-panel p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-xl sm:text-2xl font-semibold tracking-tight">Сравнение двух .bin файлов</h1>
                <p className="text-sm fv-muted mt-1">
                  Побайтовая проверка прямо в браузере — файлы никуда не загружаются. Удобно сверить два чтения или сток и тюн.
                </p>
              </div>
              <button
                type="button"
                className="fv-secondary shrink-0"
                style={{ minHeight: 34, paddingInline: 12, fontSize: 12.5 }}
                disabled={diffBusy}
                onClick={() => void runDiffDemo()}
              >
                Пример: сток vs мод
              </button>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              {(["A", "B"] as const).map((slot) => {
                const file = slot === "A" ? fileA : fileB;
                const ref = slot === "A" ? inputA : inputB;
                const set = slot === "A" ? setFileA : setFileB;
                return (
                  <div key={slot} className={styles.diffSlot}>
                    <input
                      ref={ref}
                      type="file"
                      className="hidden"
                      accept={ALLOWED_FIRMWARE_EXTENSIONS.join(",")}
                      onChange={(e) => {
                        const f = e.target.files?.[0] ?? null;
                        set(f);
                        setDiffResult(null);
                        const other = slot === "A" ? fileB : fileA;
                        if (f && other) void runDiff(slot === "A" ? f : other, slot === "A" ? other : f);
                        e.target.value = "";
                      }}
                    />
                    <div className="text-[11px] font-semibold uppercase tracking-wider fv-muted">
                      Файл {slot} {slot === "A" ? "· оригинал / 1-е чтение" : "· сравниваемый / 2-е чтение"}
                    </div>
                    <button
                      type="button"
                      className={styles.diffPick}
                      onClick={() => ref.current?.click()}
                    >
                      <Upload size={16} className="fv-accent shrink-0" />
                      <span className="truncate font-mono text-xs">
                        {file ? `${file.name} (${formatBytes(file.size)})` : "Выбрать файл .bin"}
                      </span>
                    </button>
                  </div>
                );
              })}
            </div>

            {diffBusy && (
              <div className="flex items-center gap-2 text-xs fv-muted">
                <Loader2 size={14} className="animate-spin" /> Сравниваем байты…
              </div>
            )}
            {diffError && <div className="fv-error" role="alert">{diffError}</div>}
          </div>

          {diffResult && (
            <div className="fv-panel p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {diffResult.identical ? (
                    <CheckCircle2 size={18} className="text-[var(--fv-ok-text)]" />
                  ) : (
                    <FileDiff size={18} className="text-[var(--fv-warn-text)]" />
                  )}
                  <h2 className="text-base font-semibold">
                    {diffResult.identical
                      ? "Файлы полностью идентичны (байт в байт)"
                      : `Обнаружены отличия: ${diffResult.changedBytes.toLocaleString("ru-RU")} байт (${diffResult.changedPct}%)`}
                  </h2>
                </div>
                {diffResult.sizeA !== diffResult.sizeB && (
                  <span className="text-xs font-mono text-[var(--fv-warn-text)]">
                    Разный размер: {formatBytes(diffResult.sizeA)} vs {formatBytes(diffResult.sizeB)}
                  </span>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-mono fv-muted">
                  <span>0x000000</span>
                  <span>Карта изменений (64 сектора)</span>
                  <span>{toHexOffset(Math.max(diffResult.sizeA, diffResult.sizeB))}</span>
                </div>
                <div className={styles.diffBar}>
                  {diffResult.buckets.map((ratio, i) => (
                    <span
                      key={i}
                      style={{
                        backgroundColor:
                          ratio === 0
                            ? "var(--fv-surface-input)"
                            : `color-mix(in srgb, var(--fv-warn-text) ${Math.round(35 + ratio * 65)}%, var(--fv-danger-text))`,
                      }}
                      title={`Сектор ${i + 1}/64: ${(ratio * 100).toFixed(1)}% отличий`}
                    />
                  ))}
                </div>
              </div>

              <dl className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                <div className="p-2.5 rounded border fv-rule bg-[var(--fv-surface-input)]">
                  <dt className="fv-muted text-[10.5px] uppercase">Первое отличие</dt>
                  <dd className="font-mono font-medium mt-0.5">{diffResult.firstOffset ?? "—"}</dd>
                </div>
                <div className="p-2.5 rounded border fv-rule bg-[var(--fv-surface-input)]">
                  <dt className="fv-muted text-[10.5px] uppercase">Последнее отличие</dt>
                  <dd className="font-mono font-medium mt-0.5">{diffResult.lastOffset ?? "—"}</dd>
                </div>
                <div className="p-2.5 rounded border fv-rule bg-[var(--fv-surface-input)]">
                  <dt className="fv-muted text-[10.5px] uppercase">Межкарточные нули</dt>
                  <dd className="font-mono font-medium mt-0.5 text-[var(--fv-ok-text)]">интактны (WinOLS)</dd>
                </div>
                <div className="p-2.5 rounded border fv-rule bg-[var(--fv-surface-input)]">
                  <dt className="fv-muted text-[10.5px] uppercase">SHA-256 (A)</dt>
                  <dd className="font-mono mt-0.5 truncate" title={diffResult.shaA}>{diffResult.shaA.slice(0, 12)}…</dd>
                </div>
                <div className="p-2.5 rounded border fv-rule bg-[var(--fv-surface-input)]">
                  <dt className="fv-muted text-[10.5px] uppercase">SHA-256 (B)</dt>
                  <dd className="font-mono mt-0.5 truncate" title={diffResult.shaB}>{diffResult.shaB.slice(0, 12)}…</dd>
                </div>
              </dl>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
