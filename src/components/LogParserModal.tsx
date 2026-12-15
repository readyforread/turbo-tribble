"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertCircle, ArrowRight, CheckCircle2, FileText, Loader2, Search, Send, X,
} from "lucide-react";
import { formatPriceRub, pluralRu, type DtcEntry } from "@/lib/format";
import { searchBus } from "@/lib/local-store";
import { hapticImpact, hapticSelection } from "@/lib/twa";
import type { CustomRequestPrefill } from "./CustomRequestModal";

interface BatchRow {
  query: string;
  norm: string;
  vendor: string;
  found: boolean;
  tunesCount: number;
  priceFrom: number | null;
  vehicle: string | null;
  ecuName: string | null;
  swRaw: string | null;
  tags: string[];
}

interface ParseResponse {
  dtc: DtcEntry[];
  recommendedTags: string[];
  results: BatchRow[];
  foundCount: number;
  missingCount: number;
}

const SAMPLES = [
  {
    label: "Лог PCMflash",
    text: `Модуль: 71 Bosch MEDC17 Bench\nАппаратный номер: 0281-031-482\nВерсия ПО: 1037523456\nКалибровка: O_7HHL0-0000286B-005\nЧтение завершено успешно.`,
  },
  {
    label: "Сообщение + DTC",
    text: `Привет! Приехал Tiguan 2.0 TDI, софт 04L906026EK_4518.\nГорят ошибки P2002 и P0401, нужно отключить экологию.`,
  },
  {
    label: "Список софтов",
    text: `1037523456\n89663-33U21\nI765BH03\n10SW998877`,
  },
];

interface LogParserModalProps {
  initialText?: string;
  onClose: () => void;
  onOpenRequest: (prefill: CustomRequestPrefill) => void;
}

export function LogParserModal({ initialText = "", onClose, onOpenRequest }: LogParserModalProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState(initialText);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [data, setData] = useState<ParseResponse | null>(null);
  const autoRan = useRef(false);

  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);

  async function runParse(source: string) {
    const trimmed = source.trim();
    if (!trimmed) {
      setError("Вставьте текст лога, сообщение клиента или список идентификаторов.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/stocks/parse-log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: trimmed }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Не удалось разобрать текст");
      setData(json as ParseResponse);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка проверки");
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (initialText.trim() && !autoRan.current) {
      autoRan.current = true;
      const timer = window.setTimeout(() => { void runParse(initialText); }, 0);
      return () => window.clearTimeout(timer);
    }
  }, [initialText]);

  function jumpTo(query?: string, tag?: string) {
    hapticSelection();
    searchBus.emit({ query, tag });
    onClose();
  }

  return (
    <dialog
      ref={dialog}
      className="fv-dialog fv-scroll"
      style={{ ["--fv-dialog-w" as string]: "620px" }}
      aria-labelledby="log-parser-title"
      onCancel={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="px-5 pb-5 sm:px-6 sm:pb-6">
        <div className="flex items-center justify-between py-4 border-b fv-rule">
          <div className="flex items-center gap-2.5">
            <FileText size={18} className="fv-accent" />
            <div>
              <h2 id="log-parser-title" className="text-base font-semibold leading-tight">
                Разбор лога, DTC и списка софтов
              </h2>
              <p className="text-xs fv-muted mt-0.5">
                Вставьте вывод PCMflash / BitBox / KTAG, сообщение клиента или до 16 SW
              </p>
            </div>
          </div>
          <button type="button" className="fv-icon -mr-2" aria-label="Закрыть окно" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="pt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="fv-muted mr-1">Примеры:</span>
            {SAMPLES.map((s) => (
              <button
                key={s.label}
                type="button"
                className="px-2.5 py-1 rounded border fv-rule hover:border-[var(--fv-border-hover)] text-[var(--fv-value)] bg-[var(--fv-surface-input)]"
                onClick={() => {
                  setText(s.text);
                  hapticImpact("light");
                  void runParse(s.text);
                }}
              >
                {s.label}
              </button>
            ))}
          </div>

          <textarea
            rows={5}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={"Например:\nАппаратный номер: 0281-031-482\nВерсия ПО: 1037523456\nОшибки: P2002, P0401"}
            className="w-full rounded border px-3 py-2.5 text-xs font-mono leading-relaxed outline-none resize-y bg-[var(--fv-surface-input)] border-[var(--fv-border-strong)] focus:border-[var(--fv-accent-text)]"
          />

          <div className="flex items-center justify-between gap-3">
            <span className="text-[11px] fv-muted">
              Распознаём SW/HW/CAL и ошибки OBD-II (P0420, P2002, P0401, P20EE…)
            </span>
            <button
              type="button"
              className="fv-primary shrink-0"
              style={{ minHeight: 38, paddingInline: 16, fontSize: 13 }}
              disabled={busy || !text.trim()}
              onClick={() => void runParse(text)}
            >
              {busy ? <Loader2 size={15} className="animate-spin" /> : <Search size={15} />}
              Разобрать
            </button>
          </div>

          {error && <p className="fv-error" role="alert">{error}</p>}

          {data && (
            <div className="pt-2 space-y-4 border-t fv-rule">
              {/* Detected DTC codes */}
              {data.dtc.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider fv-muted">
                    Коды ошибок OBD-II ({data.dtc.length})
                  </div>
                  <div className="space-y-1.5">
                    {data.dtc.map((d) => (
                      <div
                        key={d.code}
                        className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded border fv-rule bg-[var(--fv-surface-input)] text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-mono font-semibold text-[var(--fv-warn-text)] mr-2">
                            {d.code}
                          </span>
                          <span className="text-[var(--fv-value)]">{d.title}</span>
                        </div>
                        <button
                          type="button"
                          className="inline-flex items-center gap-1 font-medium fv-accent hover:underline shrink-0"
                          onClick={() => jumpTo(data.results.find((r) => r.found)?.swRaw ?? undefined, d.tag)}
                        >
                          {d.tag} <ArrowRight size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Batch SW/HW results */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider fv-muted">
                  <span>Идентификаторы ({data.results.length})</span>
                  {data.results.length > 0 && (
                    <span className="font-mono normal-case font-medium">
                      В базе: {data.foundCount} · Нет: {data.missingCount}
                    </span>
                  )}
                </div>

                {data.results.length === 0 ? (
                  <p className="text-xs fv-muted py-2">
                    Идентификаторы SW/HW в тексте не распознаны. Попробуйте вставить чистые номера построчно.
                  </p>
                ) : (
                  <div className="border fv-rule rounded divide-y divide-[var(--fv-border)] overflow-hidden">
                    {data.results.map((row) => (
                      <div
                        key={row.norm}
                        className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 px-3 py-2.5 bg-[var(--fv-surface-input)] text-xs"
                      >
                        <div className="flex items-start gap-2 min-w-0 flex-1">
                          {row.found ? (
                            <CheckCircle2 size={15} className="shrink-0 mt-0.5 text-[var(--fv-ok-text)]" />
                          ) : (
                            <AlertCircle size={15} className="shrink-0 mt-0.5 fv-muted" />
                          )}
                          <div className="min-w-0">
                            <div className="font-mono font-medium break-all">{row.swRaw || row.query}</div>
                            {row.found ? (
                              <div className="fv-muted truncate">
                                {row.vehicle} · {row.ecuName} · {row.tunesCount}{" "}
                                {pluralRu(row.tunesCount, "решение", "решения", "решений")}
                                {row.priceFrom !== null ? ` · от ${formatPriceRub(row.priceFrom)}` : ""}
                              </div>
                            ) : (
                              <div className="fv-muted">Пока нет в базе</div>
                            )}
                          </div>
                        </div>

                        {row.found ? (
                          <button
                            type="button"
                            className="fv-secondary shrink-0"
                            style={{ minHeight: 30, paddingInline: 11, fontSize: 12 }}
                            onClick={() => jumpTo(row.swRaw || row.query)}
                          >
                            Открыть
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border fv-rule text-xs fv-muted hover:text-[var(--tg-theme-text-color)] shrink-0"
                            onClick={() => {
                              onClose();
                              onOpenRequest({ swQuery: row.query });
                            }}
                          >
                            <Send size={12} /> Запросить
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
