"use client";

import { useEffect, useState } from "react";
import {
  Check,
  CheckCircle2,
  Copy,
  Database,
  Download,
  FileCode2,
  FolderTree,
  Loader2,
  Paperclip,
  Play,
  RefreshCw,
  Shield,
  Terminal,
} from "lucide-react";
import {
  formatBytes,
  formatDateTimeRu,
  formatPriceRub,
  type CustomRequestDTO,
} from "@/lib/format";
import { getTelegramHeaders, hapticImpact } from "@/lib/twa";

interface OverviewData {
  telemetry: {
    pgTrgmActive: boolean;
    pgTrgmVersion: string;
    ginIndexes: string[];
    trigramLatencyMs: number;
    deliveryMode: string;
    storageIsolated: boolean;
  };
  counts: {
    brands: number;
    models: number;
    ecus: number;
    stocks: number;
    tunes: number;
    paidOrders: number;
    pendingOrders: number;
    paidRevenueRub: number;
    openRequests: number;
    totalRequests: number;
  };
  authorDistribution: { authorName: string; tunesCount: number }[];
  recentDownloads: {
    id: number;
    attemptNumber: number;
    statusCode: number;
    ipAddress: string | null;
    deliveryMode: string;
    createdAt: string;
    invId: number;
    fileName: string;
  }[];
  artifacts: {
    id: string;
    label: string;
    description: string;
    language: string;
    content: string;
  }[];
}

interface DryRunResult {
  scannedFolders: number;
  stocksDetected: number;
  tunesDetected: number;
  errorsCount: number;
  elapsedMs: number;
  storageRoot: string;
  preview: {
    folder: string;
    stockFile: string;
    tuneFile: string;
    sha256Short: string;
    sizeBytes: number;
    detectedTags: string[];
    isCsCalculated: boolean;
    authorName: string;
  }[];
}

interface SystemConsoleViewProps {
  onToast: (msg: string, tone?: "ok" | "error") => void;
  onRequestsChanged: () => void;
}

const MONOREPO_TREE = `flashvault/
├── src/
│   ├── app/
│   │   ├── api/
│   │   │   ├── auth/telegram/route.ts         # Валидация HMAC-SHA256 initData
│   │   │   ├── catalog/filters/route.ts       # Каскадный фильтр Марка → Модель → ЭБУ
│   │   │   ├── tunes/search/route.ts          # Нормализованный поиск SW/HW (pg_trgm)
│   │   │   ├── stocks/match/route.ts          # Потоковый SHA-256 + ASCII-сканер .bin
│   │   │   ├── stocks/sample/[kind]/route.ts  # Тестовые дампы (exact / padded / rare)
│   │   │   ├── orders/create/route.ts         # Фиксация цены и счёт Robokassa SHA-256
│   │   │   ├── orders/my/route.ts             # История покупок и активные токены
│   │   │   ├── orders/[id]/simulate-pay/      # Тестовый триггер ResultURL (sandbox)
│   │   │   ├── webhooks/robokassa/route.ts    # Боевой ResultURL webhook (OK{InvId})
│   │   │   ├── download/[token]/route.ts      # SELECT FOR UPDATE + X-Accel-Redirect / 410
│   │   │   ├── requests/route.ts              # Заявки на отсутствующие софты (без оплаты)
│   │   │   ├── bot/messages/route.ts          # Чеки в ЛС бота и тихий админ-чат
│   │   │   └── admin/                         # Телеметрия БД и dry-run импортер
│   │   ├── globals.css                        # Нативные CSS-переменные --tg-theme-*
│   │   └── page.tsx                           # Главная точка входа Telegram Mini App
│   ├── components/                            # Модульный UI React + TypeScript
│   ├── db/                                    # Drizzle ORM schema.ts и seed.ts
│   └── lib/                                   # Нормализация, ASCII-regex, Robokassa, TWA
├── db/
│   └── schema.sql                             # Чистый PostgreSQL 15+ DDL + GIN pg_trgm
├── nginx/
│   └── nginx.conf                             # internal; + X-Accel-Redirect для 80 ГБ
├── scripts/
│   ├── import_archive.py                      # CLI массового импорта 15 000 пар (.bin)
│   └── prices_sample.csv                      # Шаблон CSV прайс-листа
├── storage/                                   # Изолировано вне public/ (0 публичного доступа)
│   ├── firmwares/                             # Исходные стоки и модифицированные .bin
│   └── custom_requests/                       # Загруженные редкие стоки из заявок
└── docker-compose.yml                         # PostgreSQL 16 + App + Nginx (RO volume)`;

const STAGES_ROADMAP = [
  { num: 1, title: "Архитектура, PostgreSQL DDL (pg_trgm) и Nginx X-Accel-Redirect", done: true },
  { num: 2, title: "CLI-скрипт массового импорта 15 000 пар + CSV прайс-лист", done: true },
  { num: 3, title: "Telegram initData HMAC-SHA256, поиск SW/HW и авто-подбор .bin", done: true },
  { num: 4, title: "Robokassa SHA-256, одноразовые токены (2 попытки / 24 ч) и 410 Gone", done: true },
  { num: 5, title: "Telegram-уведомления (чеки в ЛС и тихие заявки в админ-чат)", done: true },
  { num: 6, title: "Адаптивный Telegram Mini App UI с нативной Dark/Light темой", done: true },
];

export function SystemConsoleView({
  onToast,
  onRequestsChanged,
}: SystemConsoleViewProps) {
  const [subTab, setSubTab] = useState<"requests" | "db" | "infra">("db");
  const [overview, setOverview] = useState<OverviewData | null>(null);
  const [requests, setRequests] = useState<CustomRequestDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeArtifactId, setActiveArtifactId] = useState("schema");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [dryRunLoading, setDryRunLoading] = useState(false);
  const [dryRun, setDryRun] = useState<DryRunResult | null>(null);

  const fetchAllData = async () => {
    const [ovRes, reqRes] = await Promise.all([
      fetch("/api/admin/overview", {
        headers: getTelegramHeaders(),
        cache: "no-store",
      }),
      fetch("/api/requests?scope=all", {
        headers: getTelegramHeaders(),
        cache: "no-store",
      }),
    ]);
    const ov = ovRes.ok ? ((await ovRes.json()) as OverviewData) : null;
    const reqs = reqRes.ok
      ? (((await reqRes.json()).requests as CustomRequestDTO[]) || [])
      : null;
    return { ov, reqs };
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      const { ov, reqs } = await fetchAllData();
      if (ov) setOverview(ov);
      if (reqs) setRequests(reqs);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { ov, reqs } = await fetchAllData();
        if (!cancelled) {
          if (ov) setOverview(ov);
          if (reqs) setRequests(reqs);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleStatusChange = async (id: number, status: string) => {
    try {
      const res = await fetch(`/api/requests/${id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          ...getTelegramHeaders(),
        },
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error("Ошибка сохранения статуса");
      setRequests((prev) =>
        prev.map((r) => (r.id === id ? { ...r, status } : r))
      );
      onRequestsChanged();
      onToast(`Статус заявки #${id} обновлён`, "ok");
    } catch {
      onToast("Не удалось обновить статус", "error");
    }
  };

  const handleDryRun = async () => {
    setDryRunLoading(true);
    hapticImpact("light");
    try {
      const res = await fetch("/api/admin/dry-run-import", {
        method: "POST",
        headers: getTelegramHeaders(),
      });
      if (!res.ok) throw new Error("Ошибка запуска dry-run");
      const data = (await res.json()) as DryRunResult;
      setDryRun(data);
      onToast(
        `Dry-run завершён: ${data.stocksDetected} стоков, ${data.tunesDetected} тюнов за ${data.elapsedMs} мс`,
        "ok"
      );
    } catch {
      onToast("Не удалось выполнить dry-run импорта", "error");
    } finally {
      setDryRunLoading(false);
    }
  };

  const copyText = async (id: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      hapticImpact("light");
      onToast(`${label} скопирован`, "ok");
      window.setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // noop
    }
  };

  const activeArtifact =
    overview?.artifacts.find((a) => a.id === activeArtifactId) ||
    overview?.artifacts[0];
  const maxAuthorCount = Math.max(
    1,
    ...(overview?.authorDistribution.map((a) => a.tunesCount) || [1])
  );

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          className="inline-flex rounded p-1 border overflow-x-auto no-scrollbar max-w-full"
          style={{
            backgroundColor: "var(--tg-theme-secondary-bg-color)",
            borderColor: "var(--fv-border)",
          }}
        >
          {(
            [
              { id: "db", label: "Архив и БД" },
              { id: "requests", label: `Заявки (${requests.length})` },
              { id: "infra", label: "Инфра и Этап 1" },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className="rounded px-3 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap"
              style={{
                backgroundColor:
                  subTab === t.id ? "var(--tg-theme-button-color)" : "transparent",
                color:
                  subTab === t.id
                    ? "var(--tg-theme-button-text-color)"
                    : "var(--tg-theme-hint-color)",
              }}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void loadAll()}
          className="w-9 h-9 rounded border flex items-center justify-center cursor-pointer"
          style={{
            backgroundColor: "var(--tg-theme-secondary-bg-color)",
            borderColor: "var(--fv-border)",
            color: "var(--tg-theme-hint-color)",
          }}
          aria-label="Обновить данные консоли"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
        </button>
      </div>

      {loading && !overview ? (
        <div className="py-12 flex justify-center">
          <Loader2
            className="w-6 h-6 animate-spin"
            style={{ color: "var(--tg-theme-button-color)" }}
          />
        </div>
      ) : null}

      {subTab === "db" && overview && (
        <div className="space-y-4">
          {/* KPI Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            {[
              {
                label: "Стоковых пар",
                value: String(overview.counts.stocks),
                sub: `${overview.counts.brands} марок · ${overview.counts.ecus} ЭБУ`,
              },
              {
                label: "Готовых тюнов",
                value: String(overview.counts.tunes),
                sub: "8 калибровщиков",
              },
              {
                label: "Оплачено заказов",
                value: String(overview.counts.paidOrders),
                sub: `В ожидании: ${overview.counts.pendingOrders}`,
              },
              {
                label: "Оборот (авто)",
                value: formatPriceRub(overview.counts.paidRevenueRub),
                sub: `Заявок новых: ${overview.counts.openRequests}`,
              },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="rounded border p-3.5"
                style={{
                  backgroundColor: "var(--tg-theme-secondary-bg-color)",
                  borderColor: "var(--fv-border)",
                }}
              >
                <div
                  className="text-[11px]"
                  style={{ color: "var(--tg-theme-hint-color)" }}
                >
                  {kpi.label}
                </div>
                <div className="text-xl font-bold font-mono tabular-nums mt-1">
                  {kpi.value}
                </div>
                <div
                  className="text-[10px] mt-1 truncate"
                  style={{ color: "var(--tg-theme-hint-color)" }}
                >
                  {kpi.sub}
                </div>
              </div>
            ))}
          </div>

          {/* PostgreSQL pg_trgm & Protected Delivery telemetry */}
          <div
            className="rounded border p-4 space-y-3"
            style={{
              backgroundColor: "var(--tg-theme-secondary-bg-color)",
              borderColor: "var(--fv-border)",
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-semibold">
                <Database
                  className="w-4 h-4"
                  style={{ color: "var(--tg-theme-button-color)" }}
                />
                <span>PostgreSQL · pg_trgm и защищённое хранилище</span>
              </div>
              <span
                className="rounded border px-2 py-0.5 text-[11px] font-mono"
                style={{
                  backgroundColor: overview.telemetry.pgTrgmActive
                    ? "var(--fv-ok-bg)"
                    : "var(--fv-warn-bg)",
                  borderColor: overview.telemetry.pgTrgmActive
                    ? "var(--fv-ok-border)"
                    : "var(--fv-warn-border)",
                  color: overview.telemetry.pgTrgmActive
                    ? "var(--fv-ok-text)"
                    : "var(--fv-warn-text)",
                }}
              >
                pg_trgm v{overview.telemetry.pgTrgmVersion} ·{" "}
                {overview.telemetry.trigramLatencyMs} мс
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {overview.telemetry.ginIndexes.map((idx) => (
                <span
                  key={idx}
                  className="rounded border px-2 py-0.5 text-[11px] font-mono"
                  style={{
                    backgroundColor: "var(--fv-surface-input)",
                    borderColor: "var(--fv-border-strong)",
                    color: "var(--tg-theme-hint-color)",
                  }}
                >
                  GIN: {idx}
                </span>
              ))}
            </div>

            <div
              className="flex flex-wrap items-center gap-4 text-xs pt-1"
              style={{ color: "var(--tg-theme-hint-color)" }}
            >
              <span className="inline-flex items-center gap-1.5">
                <Shield
                  className="w-3.5 h-3.5"
                  style={{ color: "var(--fv-ok-text)" }}
                />
                Режим выдачи: <strong style={{ color: "var(--tg-theme-text-color)" }}>{overview.telemetry.deliveryMode}</strong>
              </span>
              <span>Хранилище изолировано вне /public</span>
            </div>
          </div>

          {/* Deterministic Calibrator Distribution (SHA-256 % 8) */}
          <div
            className="rounded border p-4 space-y-3"
            style={{
              backgroundColor: "var(--tg-theme-secondary-bg-color)",
              borderColor: "var(--fv-border)",
            }}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-sm font-semibold">
                Распределение калибровщиков (SHA-256 mod 8)
              </div>
              <span
                className="text-[11px] font-mono"
                style={{ color: "var(--tg-theme-hint-color)" }}
              >
                Детерминированно
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {overview.authorDistribution.map((row) => (
                <div key={row.authorName} className="space-y-1">
                  <div className="flex items-center justify-between text-xs">
                    <span style={{ color: "var(--tg-theme-hint-color)" }}>
                      {row.authorName}
                    </span>
                    <span className="font-mono font-medium tabular-nums">
                      {row.tunesCount}
                    </span>
                  </div>
                  <div
                    className="h-1.5 rounded overflow-hidden"
                    style={{ backgroundColor: "var(--fv-surface-input)" }}
                  >
                    <div
                      className="h-full rounded"
                      style={{
                        width: `${Math.round((row.tunesCount / maxAuthorCount) * 100)}%`,
                        backgroundColor: "var(--tg-theme-button-color)",
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Dry-Run Archive Importer Preview */}
          <div
            className="rounded border p-4 space-y-3"
            style={{
              backgroundColor: "var(--tg-theme-secondary-bg-color)",
              borderColor: "var(--fv-border)",
            }}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <Terminal
                    className="w-4 h-4"
                    style={{ color: "var(--tg-theme-button-color)" }}
                  />
                  <span>Проверка импорта хранилища (--dry-run)</span>
                </div>
                <p
                  className="text-xs mt-0.5"
                  style={{ color: "var(--tg-theme-hint-color)" }}
                >
                  Рекурсивно сканирует <span className="font-mono">storage/firmwares/</span>, вычисляет SHA-256 и теги без записи в БД.
                </p>
              </div>
              <button
                type="button"
                disabled={dryRunLoading}
                onClick={() => void handleDryRun()}
                className="inline-flex items-center gap-1.5 rounded px-3.5 py-2 text-xs font-semibold cursor-pointer disabled:opacity-60"
                style={{
                  backgroundColor: "var(--tg-theme-button-color)",
                  color: "var(--tg-theme-button-text-color)",
                }}
              >
                {dryRunLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Play className="w-3.5 h-3.5" />
                )}
                <span>Запустить Dry-Run</span>
              </button>
            </div>

            {dryRun && (
              <div className="space-y-2.5 pt-1">
                <div
                  className="rounded border px-3 py-2 text-xs font-mono flex flex-wrap gap-3"
                  style={{
                    backgroundColor: "var(--fv-ok-bg)",
                    borderColor: "var(--fv-ok-border)",
                    color: "var(--fv-ok-text)",
                  }}
                >
                  <span>Папок: {dryRun.scannedFolders}</span>
                  <span>Стоков: {dryRun.stocksDetected}</span>
                  <span>Тюнов: {dryRun.tunesDetected}</span>
                  <span>Ошибок: {dryRun.errorsCount}</span>
                  <span>Время: {dryRun.elapsedMs} мс</span>
                </div>
                <div className="overflow-x-auto fv-scroll rounded border" style={{ borderColor: "var(--fv-border)" }}>
                  <table className="w-full text-left text-[11px] border-collapse">
                    <thead>
                      <tr
                        className="border-b"
                        style={{
                          backgroundColor: "var(--fv-surface-input)",
                          borderColor: "var(--fv-border)",
                          color: "var(--tg-theme-hint-color)",
                        }}
                      >
                        <th className="px-3 py-2 font-medium">Тюн-файл</th>
                        <th className="px-3 py-2 font-medium">SHA-256</th>
                        <th className="px-3 py-2 font-medium">Теги</th>
                        <th className="px-3 py-2 font-medium">Калибровщик</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dryRun.preview.slice(0, 8).map((row) => (
                        <tr
                          key={row.tuneFile}
                          className="border-b last:border-b-0"
                          style={{ borderColor: "var(--fv-border)" }}
                        >
                          <td className="px-3 py-2 font-mono max-w-[220px] truncate">
                            {row.tuneFile}
                          </td>
                          <td
                            className="px-3 py-2 font-mono whitespace-nowrap"
                            style={{ color: "var(--tg-theme-hint-color)" }}
                          >
                            {row.sha256Short}
                          </td>
                          <td className="px-3 py-2 whitespace-nowrap">
                            {row.detectedTags.join(", ")}
                          </td>
                          <td
                            className="px-3 py-2 whitespace-nowrap"
                            style={{ color: "var(--tg-theme-hint-color)" }}
                          >
                            {row.authorName}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>

          {/* Audit log of download attempts */}
          {overview.recentDownloads.length > 0 && (
            <div
              className="rounded border p-4 space-y-2.5"
              style={{
                backgroundColor: "var(--tg-theme-secondary-bg-color)",
                borderColor: "var(--fv-border)",
              }}
            >
              <div className="text-sm font-semibold">
                Журнал выдачи файлов (SELECT FOR UPDATE)
              </div>
              <div className="space-y-1.5">
                {overview.recentDownloads.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded border px-3 py-2 text-xs font-mono"
                    style={{
                      backgroundColor: "var(--fv-surface-input)",
                      borderColor: "var(--fv-border)",
                    }}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="rounded px-1.5 py-0.5 text-[10px] font-bold"
                        style={{
                          backgroundColor:
                            log.statusCode === 200
                              ? "var(--fv-ok-bg)"
                              : "var(--fv-danger-bg)",
                          color:
                            log.statusCode === 200
                              ? "var(--fv-ok-text)"
                              : "var(--fv-danger-text)",
                        }}
                      >
                        {log.statusCode}
                      </span>
                      <span className="shrink-0">#{log.invId}</span>
                      <span
                        className="truncate text-[11px]"
                        style={{ color: "var(--tg-theme-hint-color)" }}
                      >
                        {log.fileName}
                      </span>
                    </div>
                    <span
                      className="text-[10px] shrink-0"
                      style={{ color: "var(--tg-theme-hint-color)" }}
                    >
                      попытка #{log.attemptNumber} · {formatDateTimeRu(log.createdAt)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {subTab === "requests" && (
        <div className="space-y-3">
          {requests.length === 0 ? (
            <div
              className="rounded border p-8 text-center text-xs"
              style={{
                backgroundColor: "var(--tg-theme-secondary-bg-color)",
                borderColor: "var(--fv-border)",
                color: "var(--tg-theme-hint-color)",
              }}
            >
              Очередь редких софтов пуста.
            </div>
          ) : (
            requests.map((req) => (
              <div
                key={req.id}
                className="rounded border p-4 space-y-2.5"
                style={{
                  backgroundColor: "var(--tg-theme-secondary-bg-color)",
                  borderColor: "var(--fv-border)",
                }}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-mono" style={{ color: "var(--tg-theme-hint-color)" }}>
                      #{req.id} · {req.userLabel} · {formatDateTimeRu(req.createdAt)}
                    </div>
                    <div className="text-sm font-semibold mt-0.5">
                      {req.vehicleInfo || "Автомобиль не указан"}
                    </div>
                  </div>
                  <select
                    value={req.status}
                    onChange={(e) => void handleStatusChange(req.id, e.target.value)}
                    className="rounded border px-2.5 py-1.5 text-xs font-medium cursor-pointer outline-none"
                    style={{
                      backgroundColor: "var(--fv-surface-input)",
                      borderColor: "var(--fv-border-strong)",
                    }}
                  >
                    <option value="new">Новая</option>
                    <option value="reviewed">Просмотрено</option>
                    <option value="added_to_base">Добавлено в базу</option>
                    <option value="archived">Архив</option>
                  </select>
                </div>

                {(req.swQuery || req.hwQuery) && (
                  <div
                    className="text-xs font-mono"
                    style={{ color: "var(--tg-theme-button-color)" }}
                  >
                    {req.swQuery ? `SW: ${req.swQuery}` : ""}{" "}
                    {req.hwQuery ? `· HW: ${req.hwQuery}` : ""}
                  </div>
                )}

                <div className="flex flex-wrap gap-1.5">
                  {req.requestedOptions.map((o) => (
                    <span
                      key={o}
                      className="rounded border px-2 py-0.5 text-[11px]"
                      style={{
                        backgroundColor: "var(--fv-surface-input)",
                        borderColor: "var(--fv-border-strong)",
                      }}
                    >
                      {o}
                    </span>
                  ))}
                </div>

                {req.comment && (
                  <p
                    className="text-xs leading-relaxed"
                    style={{ color: "var(--tg-theme-hint-color)" }}
                  >
                    {req.comment}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
                  <span style={{ color: "var(--tg-theme-hint-color)" }}>
                    Контакт: <span className="font-mono">{req.contactInfo || "—"}</span>
                  </span>
                  {req.fileName && (
                    <a
                      href={`/api/requests/${req.id}`}
                      className="inline-flex items-center gap-1.5 font-mono rounded border px-2.5 py-1 hover:brightness-110"
                      style={{
                        backgroundColor: "var(--fv-accent-soft)",
                        borderColor: "var(--fv-accent-border)",
                        color: "var(--tg-theme-button-color)",
                      }}
                    >
                      <Paperclip className="w-3 h-3" />
                      <span className="max-w-[180px] truncate">{req.fileName}</span>
                      {req.fileSizeBytes ? (
                        <span>({formatBytes(req.fileSizeBytes)})</span>
                      ) : null}
                      <Download className="w-3 h-3" />
                    </a>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {subTab === "infra" && overview && (
        <div className="space-y-4">
          {/* 6-stage Architecture Checklist */}
          <div
            className="rounded border p-4 space-y-2.5"
            style={{
              backgroundColor: "var(--tg-theme-secondary-bg-color)",
              borderColor: "var(--fv-border)",
            }}
          >
            <div className="text-sm font-semibold">
              Дорожная карта реализации (Этапы 1–6)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {STAGES_ROADMAP.map((st) => (
                <div
                  key={st.num}
                  className="flex items-start gap-2 rounded border p-2.5 text-xs"
                  style={{
                    backgroundColor: "var(--fv-surface-input)",
                    borderColor: "var(--fv-ok-border)",
                  }}
                >
                  <CheckCircle2
                    className="w-4 h-4 shrink-0 mt-0.5"
                    style={{ color: "var(--fv-ok-text)" }}
                  />
                  <span>
                    <strong className="font-mono">Этап {st.num}:</strong>{" "}
                    {st.title}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* Monorepo File Tree */}
          <div
            className="rounded border overflow-hidden"
            style={{
              backgroundColor: "var(--tg-theme-secondary-bg-color)",
              borderColor: "var(--fv-border)",
            }}
          >
            <div
              className="px-4 py-2.5 border-b flex items-center justify-between gap-2"
              style={{ borderColor: "var(--fv-border)" }}
            >
              <span className="inline-flex items-center gap-2 text-xs font-semibold">
                <FolderTree
                  className="w-4 h-4"
                  style={{ color: "var(--tg-theme-button-color)" }}
                />
                Структура репозитория
              </span>
              <button
                type="button"
                onClick={() => void copyText("tree", MONOREPO_TREE, "Структура проекта")}
                className="inline-flex items-center gap-1 text-[11px] font-mono cursor-pointer"
                style={{ color: "var(--tg-theme-hint-color)" }}
              >
                {copiedId === "tree" ? (
                  <Check className="w-3.5 h-3.5" style={{ color: "var(--fv-ok-text)" }} />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                Копировать
              </button>
            </div>
            <pre
              className="p-4 text-[11px] font-mono overflow-x-auto fv-scroll leading-relaxed"
              style={{ backgroundColor: "var(--fv-surface-input)" }}
            >
              {MONOREPO_TREE}
            </pre>
          </div>

          {/* Live Repository Artifact Code Viewer */}
          <div
            className="rounded border overflow-hidden"
            style={{
              backgroundColor: "var(--tg-theme-secondary-bg-color)",
              borderColor: "var(--fv-border)",
            }}
          >
            <div
              className="p-2.5 border-b flex items-center gap-1.5 overflow-x-auto no-scrollbar"
              style={{ borderColor: "var(--fv-border)" }}
            >
              {overview.artifacts.map((art) => (
                <button
                  key={art.id}
                  type="button"
                  onClick={() => setActiveArtifactId(art.id)}
                  className="inline-flex items-center gap-1.5 rounded px-3 py-1.5 text-xs font-mono whitespace-nowrap cursor-pointer border"
                  style={{
                    backgroundColor:
                      activeArtifact?.id === art.id
                        ? "var(--fv-accent-soft)"
                        : "transparent",
                    borderColor:
                      activeArtifact?.id === art.id
                        ? "var(--fv-accent-border)"
                        : "transparent",
                    color:
                      activeArtifact?.id === art.id
                        ? "var(--tg-theme-button-color)"
                        : "var(--tg-theme-hint-color)",
                  }}
                >
                  <FileCode2 className="w-3.5 h-3.5" />
                  {art.label}
                </button>
              ))}
            </div>

            {activeArtifact && (
              <>
                <div
                  className="px-4 py-2 border-b flex items-center justify-between gap-2 text-xs"
                  style={{
                    borderColor: "var(--fv-border)",
                    color: "var(--tg-theme-hint-color)",
                  }}
                >
                  <span className="truncate">{activeArtifact.description}</span>
                  <button
                    type="button"
                    onClick={() =>
                      void copyText(
                        activeArtifact.id,
                        activeArtifact.content,
                        activeArtifact.label
                      )
                    }
                    className="inline-flex items-center gap-1 shrink-0 font-mono text-[11px] cursor-pointer"
                    style={{ color: "var(--tg-theme-button-color)" }}
                  >
                    {copiedId === activeArtifact.id ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    Копировать
                  </button>
                </div>
                <pre
                  className="p-4 text-[11px] font-mono max-h-[420px] overflow-auto fv-scroll leading-relaxed"
                  style={{ backgroundColor: "var(--fv-surface-input)" }}
                >
                  {activeArtifact.content}
                </pre>
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
