"use client";

import { useRef, useState, type FormEvent } from "react";
import {
  CheckCircle2,
  FileUp,
  Info,
  Loader2,
  Paperclip,
  Send,
  X,
} from "lucide-react";
import {
  ALLOWED_FIRMWARE_EXTENSIONS,
  formatBytes,
  REQUEST_OPTIONS,
} from "@/lib/format";
import { getTelegramHeaders, hapticImpact, hapticNotify } from "@/lib/twa";

export interface CustomRequestPrefill {
  file?: File | null;
  fileName?: string;
  fileSha256?: string;
  fileSizeBytes?: number;
  swQuery?: string;
  hwQuery?: string;
  detectedIds?: string[];
}

interface CustomRequestModalProps {
  open: boolean;
  prefill: CustomRequestPrefill | null;
  defaultContact?: string;
  onClose: () => void;
  onSubmitted: () => void;
}

export function CustomRequestModal({
  open,
  prefill,
  defaultContact = "",
  onClose,
  onSubmitted,
}: CustomRequestModalProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [swQuery, setSwQuery] = useState(prefill?.swQuery || "");
  const [hwQuery, setHwQuery] = useState(prefill?.hwQuery || "");
  const [vehicleInfo, setVehicleInfo] = useState("");
  const [contactInfo, setContactInfo] = useState(defaultContact);
  const [comment, setComment] = useState("");
  const [selectedOptions, setSelectedOptions] = useState<string[]>(["Stage 1"]);
  const [file, setFile] = useState<File | null>(prefill?.file || null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedId, setSubmittedId] = useState<number | null>(null);

  if (!open) return null;

  const toggleOption = (opt: string) => {
    hapticImpact("light");
    setSelectedOptions((prev) =>
      prev.includes(opt) ? prev.filter((o) => o !== opt) : [...prev, opt]
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (selectedOptions.length === 0) {
      setError("Выберите хотя бы одну желаемую опцию.");
      return;
    }

    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("swQuery", swQuery);
      fd.append("hwQuery", hwQuery);
      fd.append("vehicleInfo", vehicleInfo);
      fd.append("contactInfo", contactInfo);
      fd.append("comment", comment);
      fd.append("optionsJson", JSON.stringify(selectedOptions));
      if (file) {
        fd.append("file", file);
      } else if (prefill?.fileName) {
        fd.append("fileName", prefill.fileName);
        if (prefill.fileSha256) fd.append("fileSha256", prefill.fileSha256);
        if (prefill.fileSizeBytes)
          fd.append("fileSizeBytes", String(prefill.fileSizeBytes));
      }
      if (prefill?.detectedIds?.length) {
        fd.append("detectedIdsJson", JSON.stringify(prefill.detectedIds));
      }

      const res = await fetch("/api/requests", {
        method: "POST",
        headers: getTelegramHeaders(),
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Ошибка отправки запроса");
      }
      setSubmittedId(data.request?.id ?? 1);
      hapticNotify("success");
      onSubmitted();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Не удалось отправить заявку");
      hapticNotify("error");
    } finally {
      setSubmitting(false);
    }
  };

  const activeFileName = file?.name || prefill?.fileName || null;
  const activeFileSize = file?.size ?? prefill?.fileSizeBytes ?? null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 p-0 sm:p-4"
      role="dialog" aria-modal="true" aria-labelledby="request-name"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto fv-scroll rounded-t sm:rounded border p-5 space-y-4"
        style={{
          backgroundColor: "var(--tg-theme-secondary-bg-color)",
          borderColor: "var(--fv-border-strong)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 id="request-name" className="text-lg font-semibold">Запрос прошивки</h2>
            <p
              className="text-xs mt-0.5"
              style={{ color: "var(--tg-theme-hint-color)" }}
            >
              Для пополнения каталога
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="fv-icon"
            style={{
              backgroundColor: "var(--fv-surface-elevated)",
              borderColor: "var(--fv-border)",
            }}
            aria-label="Закрыть окно"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {submittedId ? (
          <div className="py-6 text-center space-y-3">
            <CheckCircle2
              className="w-12 h-12 mx-auto"
              style={{ color: "var(--fv-ok-text)" }}
            />
            <h3 className="text-lg font-semibold">
              Заявка #{submittedId} принята
            </h3>
            <p
              className="text-sm max-w-sm mx-auto leading-relaxed"
              style={{ color: "var(--tg-theme-hint-color)" }}
            >
              Запрос сохранён. Статус можно посмотреть в разделе «Покупки → Запросы».
            </p>
            <button
              type="button"
              onClick={onClose}
              className="mt-2 rounded px-6 py-2.5 text-sm font-semibold cursor-pointer"
              style={{
                backgroundColor: "var(--tg-theme-button-color)",
                color: "var(--tg-theme-button-text-color)",
              }}
            >
              Готово
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div
              className="flex items-start gap-2 rounded border px-3 py-2.5 text-xs"
              style={{
                backgroundColor: "var(--fv-accent-soft)",
                borderColor: "var(--fv-accent-border)",
              }}
            >
              <Info
                className="w-4 h-4 shrink-0 mt-0.5"
                style={{ color: "var(--tg-theme-button-color)" }}
              />
              <span>
                Запрос бесплатный. Точного срока добавления прошивки нет.
              </span>
            </div>

            {/* File attach */}
            <div>
              <label className="block text-xs font-medium mb-1.5">
                Стоковый файл (.bin / .ori / .mpc / .fls)
              </label>
              <input
                ref={fileRef}
                type="file"
                accept={ALLOWED_FIRMWARE_EXTENSIONS.join(",")}
                className="hidden"
                onChange={(e) => {
                  const picked = e.target.files?.[0];
                  if (picked) setFile(picked);
                }}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="w-full flex items-center justify-between gap-2 rounded border border-dashed px-3.5 py-2.5 text-xs text-left cursor-pointer hover:brightness-110"
                style={{
                  backgroundColor: "var(--fv-surface-input)",
                  borderColor: activeFileName
                    ? "var(--fv-ok-border)"
                    : "var(--fv-border-strong)",
                }}
              >
                <span className="flex items-center gap-2 min-w-0">
                  {activeFileName ? (
                    <Paperclip
                      className="w-4 h-4 shrink-0"
                      style={{ color: "var(--fv-ok-text)" }}
                    />
                  ) : (
                    <FileUp
                      className="w-4 h-4 shrink-0"
                      style={{ color: "var(--tg-theme-hint-color)" }}
                    />
                  )}
                  <span className="font-mono truncate">
                    {activeFileName || "Прикрепить сток с устройства (необязательно)"}
                  </span>
                </span>
                {activeFileSize ? (
                  <span
                    className="font-mono shrink-0"
                    style={{ color: "var(--tg-theme-hint-color)" }}
                  >
                    {formatBytes(activeFileSize)}
                  </span>
                ) : null}
              </button>
            </div>

            {/* SW / HW inputs */}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="block text-xs font-medium mb-1">SW (софт)</label>
                <input
                  type="text"
                  value={swQuery}
                  onChange={(e) => setSwQuery(e.target.value)}
                  placeholder="10SW998877"
                  className="w-full rounded border px-3 py-2 text-xs font-mono outline-none focus:ring-2 focus:ring-sky-500/40"
                  style={{
                    backgroundColor: "var(--fv-surface-input)",
                    borderColor: "var(--fv-border-strong)",
                  }}
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">HW (блок)</label>
                <input
                  type="text"
                  value={hwQuery}
                  onChange={(e) => setHwQuery(e.target.value)}
                  placeholder="0281037112"
                  className="w-full rounded border px-3 py-2 text-xs font-mono outline-none focus:ring-2 focus:ring-sky-500/40"
                  style={{
                    backgroundColor: "var(--fv-surface-input)",
                    borderColor: "var(--fv-border-strong)",
                  }}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">
                Автомобиль, двигатель и ЭБУ
              </label>
              <input
                type="text"
                value={vehicleInfo}
                onChange={(e) => setVehicleInfo(e.target.value)}
                placeholder="Например: Porsche Macan S 2.9T • Bosch MG1CS047"
                className="w-full rounded border px-3 py-2 text-xs outline-none focus:ring-2 focus:ring-sky-500/40"
                style={{
                  backgroundColor: "var(--fv-surface-input)",
                  borderColor: "var(--fv-border-strong)",
                }}
              />
            </div>

            {/* Desired tuning options checkboxes */}
            <div>
              <label className="block text-xs font-medium mb-1.5">
                Желаемые опции *
              </label>
              <div className="flex flex-wrap gap-1.5">
                {REQUEST_OPTIONS.map((opt) => {
                  const active = selectedOptions.includes(opt);
                  return (
                    <button
                      key={opt}
                      type="button"
                      aria-pressed={active}
                      onClick={() => toggleOption(opt)}
                      className="rounded border px-2.5 py-1.5 text-xs font-medium transition-colors cursor-pointer"
                      style={{
                        backgroundColor: active
                          ? "var(--tg-theme-button-color)"
                          : "var(--fv-surface-input)",
                        borderColor: active
                          ? "var(--tg-theme-button-color)"
                          : "var(--fv-border-strong)",
                        color: active
                          ? "var(--tg-theme-button-text-color)"
                          : "var(--tg-theme-text-color)",
                      }}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">
                Контакт Telegram
              </label>
              <input
                type="text"
                value={contactInfo}
                onChange={(e) => setContactInfo(e.target.value)}
                placeholder="@username"
                className="w-full rounded border px-3 py-2 text-xs font-mono outline-none focus:ring-2 focus:ring-sky-500/40"
                style={{
                  backgroundColor: "var(--fv-surface-input)",
                  borderColor: "var(--fv-border-strong)",
                }}
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1">
                Комментарий (загрузчик, ошибки, нюансы)
              </label>
              <textarea
                rows={2}
                value={comment}
                onChange={(e) => setComment(e.target.value)}
                placeholder="Считано PCMflash 71 в Bench, нужны снятые разъёмы EGR..."
                className="w-full rounded border px-3 py-2 text-xs outline-none resize-none focus:ring-2 focus:ring-sky-500/40"
                style={{
                  backgroundColor: "var(--fv-surface-input)",
                  borderColor: "var(--fv-border-strong)",
                }}
              />
            </div>

            {error && (
              <div
                className="rounded border px-3 py-2 text-xs"
                style={{
                  backgroundColor: "var(--fv-danger-bg)",
                  borderColor: "var(--fv-danger-border)",
                  color: "var(--fv-danger-text)",
                }}
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 rounded px-4 py-3 text-sm font-semibold cursor-pointer disabled:opacity-60 hover:brightness-110 active:scale-[0.99]"
              style={{
                backgroundColor: "var(--tg-theme-button-color)",
                color: "var(--tg-theme-button-text-color)",
              }}
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Отправляем…</span>
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  <span>Отправить сток в запрос</span>
                </>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
