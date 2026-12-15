export const CALIBRATOR_AUTHORS = [
  "А.В.",
  "Д.К. Tuning",
  "AutoLab_Msk",
  "S.M. Chip",
  "V.N. Calibration",
  "ProTune_77",
  "Е.П.",
  "K.R. Motorsport",
] as const;

export const REQUEST_OPTIONS = [
  "Stage 1",
  "Stage 2",
  "Euro-2",
  "DPF Off",
  "EGR Off",
  "AdBlue / SCR Off",
  "TVA / Flaps Off",
  "Vmax Off",
  "Immo Off",
  "Start/Stop Off",
  "Другое",
] as const;

export const QUICK_FILTER_TAGS = [
  "Stage 1",
  "Stage 2",
  "Euro-2",
  "DPF Off",
  "EGR Off",
  "AdBlue Off",
  "Vmax Off",
] as const;

export const FLASHER_TOOLS = [
  "PCMflash",
  "BitBox",
  "CombiLoader",
  "AutoTuner",
  "Flex",
  "KTAG",
  "KESS3",
  "ScanMaster",
  "UCDS",
  "OpenBox",
] as const;

export interface DtcEntry {
  code: string;
  title: string;
  tag: string;
}

/** Common OBD-II fault codes encountered during diagnostic intake -> matching tune option. */
export const DTC_CATALOG: Record<string, { title: string; tag: string }> = {
  P0420: { title: "Низкая эффективность катализатора (ряд 1)", tag: "Euro-2" },
  P0421: { title: "Прогрев катализатора ниже порога (ряд 1)", tag: "Euro-2" },
  P0430: { title: "Низкая эффективность катализатора (ряд 2)", tag: "Euro-2" },
  P0136: { title: "Цепь датчика кислорода ДК2 (ряд 1)", tag: "Euro-2" },
  P0137: { title: "Низкий сигнал ДК2 (ряд 1)", tag: "Euro-2" },
  P0138: { title: "Высокий сигнал ДК2 (ряд 1)", tag: "Euro-2" },
  P0140: { title: "Нет активности ДК2 (ряд 1)", tag: "Euro-2" },
  P0141: { title: "Нагреватель ДК2 (ряд 1)", tag: "Euro-2" },
  P0156: { title: "Цепь датчика кислорода ДК2 (ряд 2)", tag: "Euro-2" },
  P0161: { title: "Нагреватель ДК2 (ряд 2)", tag: "Euro-2" },
  P2002: { title: "Эффективность сажевого фильтра DPF ниже порога", tag: "DPF Off" },
  P2003: { title: "Эффективность сажевого фильтра DPF (ряд 2)", tag: "DPF Off" },
  P242F: { title: "Засорение сажевого фильтра DPF (зола)", tag: "DPF Off" },
  P244A: { title: "Низкое дифференциальное давление DPF", tag: "DPF Off" },
  P244B: { title: "Высокое дифференциальное давление DPF", tag: "DPF Off" },
  P2452: { title: "Датчик дифференциального давления DPF", tag: "DPF Off" },
  P2458: { title: "Длительность регенерации DPF", tag: "DPF Off" },
  P2463: { title: "Накопление сажи в фильтре DPF", tag: "DPF Off" },
  P0400: { title: "Неисправность потока рециркуляции EGR", tag: "EGR Off" },
  P0401: { title: "Недостаточный поток EGR", tag: "EGR Off" },
  P0402: { title: "Избыточный поток EGR", tag: "EGR Off" },
  P0403: { title: "Цепь управления клапаном EGR", tag: "EGR Off" },
  P0404: { title: "Диапазон / характеристики клапана EGR", tag: "EGR Off" },
  P0405: { title: "Датчик положения EGR (низкий сигнал)", tag: "EGR Off" },
  P0409: { title: "Датчик положения клапана EGR", tag: "EGR Off" },
  P20EE: { title: "Эффективность катализатора SCR / NOx", tag: "AdBlue Off" },
  P20E8: { title: "Низкое давление восстановителя AdBlue", tag: "AdBlue Off" },
  P203F: { title: "Низкий уровень жидкости AdBlue", tag: "AdBlue Off" },
  P204F: { title: "Производительность системы SCR", tag: "AdBlue Off" },
  P2BAD: { title: "Превышение NOx (система SCR)", tag: "AdBlue Off" },
  P2BA9: { title: "Недостаточное качество восстановителя AdBlue", tag: "AdBlue Off" },
  P2200: { title: "Цепь датчика NOx (ряд 1)", tag: "AdBlue Off" },
  P2201: { title: "Диапазон датчика NOx (ряд 1)", tag: "AdBlue Off" },
  P2015: { title: "Датчик положения вихревых заслонок впуска", tag: "Flaps Off" },
  P2004: { title: "Вихревые заслонки зависли в открытом положении", tag: "Flaps Off" },
  P2008: { title: "Цепь привода вихревых заслонок", tag: "Flaps Off" },
  P2100: { title: "Цепь привода дроссельной заслонки TVA", tag: "TVA Off" },
  P2101: { title: "Диапазон привода дроссельной заслонки TVA", tag: "TVA Off" },
  P2111: { title: "Дроссельная заслонка TVA заклинила", tag: "TVA Off" },
  P0513: { title: "Неверный ключ иммобилайзера", tag: "Immo Off" },
  P1570: { title: "Блокировка запуска иммобилайзером", tag: "Immo Off" },
};

export function extractDtcCodes(text: string): DtcEntry[] {
  const seen = new Set<string>();
  const out: DtcEntry[] = [];
  const regex = /\b([PCBU][0-3][0-9A-F]{3})\b/gi;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(text)) !== null) {
    const code = m[1].toUpperCase();
    if (seen.has(code)) continue;
    const hit = DTC_CATALOG[code];
    if (hit) {
      seen.add(code);
      out.push({ code, ...hit });
    }
  }
  return out;
}

export function searchDtcPrefix(raw: string): DtcEntry[] {
  const q = raw.trim().toUpperCase().replace(/\s+/g, "");
  if (!/^[PCBU][0-9A-F]{1,4}$/.test(q)) return [];
  const out: DtcEntry[] = [];
  for (const [code, info] of Object.entries(DTC_CATALOG)) {
    if (code.startsWith(q)) {
      out.push({ code, ...info });
      if (out.length >= 5) break;
    }
  }
  return out;
}

export interface LoyaltyTier {
  id: string;
  name: string;
  minAmountRub: number;
  discountPct: number;
}

export const LOYALTY_TIERS: readonly LoyaltyTier[] = [
  { id: "base", name: "Базовый", minAmountRub: 0, discountPct: 0 },
  { id: "master", name: "Мастер", minAmountRub: 25_000, discountPct: 5 },
  { id: "service", name: "Сервис", minAmountRub: 60_000, discountPct: 10 },
  { id: "partner", name: "Партнёр", minAmountRub: 120_000, discountPct: 15 },
];

export interface LoyaltySummary {
  tier: LoyaltyTier;
  nextTier: LoyaltyTier | null;
  paidCount: number;
  totalSpentRub: number;
  remainingToNextRub: number;
  progressPct: number;
}

/** Tiers are earned by the total amount the master has paid into the archive. */
export function computeLoyalty(totalSpentRub: number, paidCount = 0): LoyaltySummary {
  let currentIdx = 0;
  for (let i = 0; i < LOYALTY_TIERS.length; i++) {
    if (totalSpentRub >= LOYALTY_TIERS[i].minAmountRub) currentIdx = i;
  }
  const tier = LOYALTY_TIERS[currentIdx];
  const nextTier = LOYALTY_TIERS[currentIdx + 1] ?? null;
  const remainingToNextRub = nextTier ? Math.max(0, nextTier.minAmountRub - totalSpentRub) : 0;
  const segments = LOYALTY_TIERS.length - 1;
  const segmentFrac = nextTier
    ? Math.min(1, Math.max(0, (totalSpentRub - tier.minAmountRub) / (nextTier.minAmountRub - tier.minAmountRub)))
    : 1;
  const progressPct = nextTier
    ? Math.min(100, Math.max(0, Math.round(((currentIdx + segmentFrac) / segments) * 100)))
    : 100;
  return { tier, nextTier, paidCount, totalSpentRub, remainingToNextRub, progressPct };
}

export function applyDiscount(priceRub: number, discountPct: number): number {
  if (!discountPct || discountPct <= 0) return priceRub;
  return Math.max(100, Math.round((priceRub * (100 - discountPct)) / 100));
}

export function parseReadMethods(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function matchesFlasherTool(readMethods: string, tool: string): boolean {
  return readMethods.toLowerCase().includes(tool.toLowerCase());
}

export function pluralRu(n: number, one: string, few: string, many: string): string {
  const mod10 = Math.abs(n) % 10;
  const mod100 = Math.abs(n) % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}

/** Legacy vehicle and tune labels can include dyno figures in parentheses. */
export function catalogLabel(text: string): string {
  return text.replace(
    /[ \t]*\([^()\r\n]*\d[ \t]*(?:л\.?[ \t]*с\.?|н[ \t]*[·⋅.]?[ \t]*м|hp|nm)[^()\r\n]*\)/giu,
    ""
  );
}

/** Use the actual options, not marketing text or the internal binary filename. */
export function tuneLabel(tune: { tags: string[]; title: string }): string {
  return tune.tags.length ? tune.tags.join(" + ") : catalogLabel(tune.title);
}

/** One line to paste into a chat when a master asks a colleague for a file. */
export function cardSummary(input: {
  brandName: string;
  modelName: string;
  generation: string;
  ecuName: string;
  swRaw: string;
  hwRaw: string;
  tags: string[];
  title: string;
  priceRub: number;
  authorName: string;
}): string {
  const generation = input.generation.split("•")[0]?.trim();
  return [
    catalogLabel(`${input.brandName} ${input.modelName}${generation ? ` (${generation})` : ""}`),
    input.ecuName,
    `SW ${input.swRaw}`,
    `HW ${input.hwRaw}`,
    tuneLabel(input),
    formatPriceRub(input.priceRub),
    `Калибровщик: ${input.authorName}`,
  ].join(" · ");
}

export interface ClientModeConfig {
  enabled: boolean;
  markupType: "fixed" | "mult";
  markupValue: number;
  hidePrice: boolean;
}

export function computeRetailPrice(baseRub: number, cfg: ClientModeConfig): number {
  if (cfg.markupType === "mult") {
    const mult = Number.isFinite(cfg.markupValue) && cfg.markupValue >= 1 ? cfg.markupValue : 2;
    return Math.round((baseRub * mult) / 100) * 100;
  }
  const add = Number.isFinite(cfg.markupValue) && cfg.markupValue >= 0 ? cfg.markupValue : 0;
  return Math.round(baseRub + add);
}

/** Clean customer-facing quote (no wholesale price, no internal calibrator name). */
export function formatClientQuote(input: {
  brandName: string;
  modelName: string;
  generation: string;
  ecuName: string;
  tags: string[];
  title: string;
  retailRub: number;
}): string {
  const gen = catalogLabel(input.generation.split("•")[0]?.trim() || "");
  const vehicle = `${input.brandName} ${input.modelName}${gen && gen !== "Base" ? ` (${gen})` : ""}`;
  return [
    `${vehicle} · ${input.ecuName}`,
    `Работы: ${tuneLabel(input)}`,
    `Стоимость под ключ: ${formatPriceRub(input.retailRub)}`,
  ].join("\n");
}

export const ALLOWED_FIRMWARE_EXTENSIONS = [
  ".bin",
  ".ori",
  ".mod",
  ".mpc",
  ".fls",
  ".epr",
  ".hex",
  ".bcf",
] as const;

export const MAX_UPLOAD_BYTES = 16 * 1024 * 1024; // 16 MB

export function normalizeIdentifier(raw: string): string {
  return raw
    .trim()
    .toUpperCase()
    .replace(/[\s\-_./\\:,;]+/g, "");
}

export function stripLeadingZeros(norm: string): string {
  const stripped = norm.replace(/^0+/, "");
  return stripped.length >= 4 ? stripped : norm;
}

export function pickAuthorDeterministic(sha256Hex: string): string {
  const clean = sha256Hex.replace(/[^0-9a-fA-F]/g, "").slice(0, 64) || "0";
  const idx = Number(BigInt(`0x${clean}`) % BigInt(CALIBRATOR_AUTHORS.length));
  return CALIBRATOR_AUTHORS[idx];
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(bytes % (1024 * 1024) === 0 ? 1 : 2)} MB`;
  }
  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${bytes} B`;
}

export function formatPriceRub(amount: number): string {
  return `${new Intl.NumberFormat("ru-RU").format(Math.round(amount))} ₽`;
}

export function formatRemainingTime(expiresAtIso: string, nowMs = Date.now()): {
  label: string;
  isExpired: boolean;
  isUrgent: boolean;
} {
  const diff = new Date(expiresAtIso).getTime() - nowMs;
  if (diff <= 0) {
    return { label: "Срок истёк", isExpired: true, isUrgent: false };
  }
  const totalMinutes = Math.floor(diff / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours >= 1) {
    return {
      label: `Ещё ${hours}ч ${String(minutes).padStart(2, "0")}м`,
      isExpired: false,
      isUrgent: hours < 3,
    };
  }
  return {
    label: `Ещё ${Math.max(1, minutes)} мин`,
    isExpired: false,
    isUrgent: true,
  };
}

export function formatDateTimeRu(iso: string): string {
  try {
    return new Intl.DateTimeFormat("ru-RU", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export interface MapZeroAnalysis {
  type: "manual" | "automated";
  label: string;
  integrityPct: number;
  zeroGapsTotal: number;
  zeroGapsIntact: number;
  bulkZeroWipes: number;
  cellEdits: number;
  confidencePct: number;
  verdict: string;
  technicalNote: string;
}

export interface FirmwareTuneDTO {
  tuneId: number;
  stockId: number;
  brandId: number;
  brandName: string;
  modelId: number;
  modelName: string;
  generation: string;
  engineCode: string | null;
  fuelType: string;
  powerStockHp: number | null;
  torqueStockNm: number | null;
  ecuId: number;
  ecuVendor: string;
  ecuName: string;
  ecuFamily: string;
  readMethods: string;
  swRaw: string;
  swNorm: string;
  hwRaw: string;
  hwNorm: string;
  calId: string | null;
  stockSha256: string;
  stockNotes: string | null;
  title: string;
  tags: string[];
  isCsCalculated: boolean;
  powerAfterHp: number | null;
  torqueAfterNm: number | null;
  priceRub: number;
  displaySizeBytes: number;
  fileSizeBytes: number;
  fileName: string;
  authorName: string;
  calibratorId: number | null;
  calibratorName: string | null;
  calibratorSlug: string | null;
  calibratorCity: string | null;
  description: string | null;
  zeroAnalysis: MapZeroAnalysis;
  matchType?: "exact_sha256" | "binary_ascii" | "text_search" | "catalog";
  matchedIdentifier?: string;
}

export interface OrderDTO {
  id: number;
  invId: number;
  amountRub: number;
  basePriceRub: number | null;
  discountPct: number;
  clientNote: string | null;
  status: string;
  paymentUrl: string | null;
  createdAt: string;
  paidAt: string | null;
  tune: {
    id: number;
    title: string;
    tags: string[];
    isCsCalculated: boolean;
    fileName: string;
    displaySizeBytes: number;
    authorName: string;
    swRaw: string;
    hwRaw: string;
    vehicleLabel: string;
    ecuName: string;
  };
  downloadToken: {
    token: string;
    maxDownloads: number;
    downloadsCount: number;
    remainingDownloads: number;
    expiresAt: string;
    isExpired: boolean;
    isAvailable: boolean;
    lastDownloadedAt: string | null;
    downloadUrl: string;
  } | null;
}

export interface CustomRequestDTO {
  id: number;
  userId: number;
  userLabel: string;
  swQuery: string | null;
  hwQuery: string | null;
  vehicleInfo: string | null;
  requestedOptions: string[];
  comment: string | null;
  fileName: string | null;
  fileSizeBytes: number | null;
  fileSha256: string | null;
  detectedIds: string[] | null;
  contactInfo: string | null;
  status: string;
  forwardedToTelegram: boolean;
  createdAt: string;
}

export interface BotMessageDTO {
  id: number;
  recipientType: string;
  title: string;
  body: string;
  actionUrl: string | null;
  actionLabel: string | null;
  deliveryStatus: string;
  createdAt: string;
}

export interface UserProfileDTO {
  id: number;
  telegramId: number;
  username: string | null;
  firstName: string;
  lastName: string | null;
  role: string;
  isTelegramVerified: boolean;
  sandboxMode: boolean;
}

export interface CalibratorSummary {
  id: number;
  slug: string;
  fullName: string;
  shortName: string;
  city: string;
  sinceYear: number;
  bio: string;
  specialties: string[];
  tools: string[];
  responseHours: number;
  isVerified: boolean;
  accent: string;
  tunesCount: number;
  reviewsCount: number;
  rating: number;
}

export interface CommentDTO {
  id: number;
  userId: number | null;
  authorName: string;
  authorContact: string | null;
  rating: number;
  body: string;
  isVerifiedPurchase: boolean;
  helpfulCount: number;
  createdAt: string;
  isOwn?: boolean;
}

export interface CommentSummary {
  count: number;
  avg: number;
  five: number;
  four: number;
  three: number;
  two: number;
  one: number;
}

export interface AccountProfileDTO {
  id: number;
  telegramId: number;
  username: string | null;
  firstName: string;
  lastName: string | null;
  role: string;
  workshopName: string | null;
  city: string | null;
  phone: string | null;
  email: string | null;
  notifyOrders: boolean;
  notifyReplies: boolean;
  createdAt: string;
  isTelegramVerified: boolean;
}

export interface AccountStatsDTO {
  paidCount: number;
  totalSpentRub: number;
  ordersTotal: number;
  pendingOrders: number;
  requests: number;
  reviews: number;
}

export function initials(name: string): string {
  return name
    .replace(/[^\p{L}\p{N}\s.-]/gu, "")
    .split(/[\s.-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function formatMonthYear(iso: string): string {
  try {
    return new Intl.DateTimeFormat("ru-RU", { month: "long", year: "numeric" }).format(new Date(iso));
  } catch {
    return iso;
  }
}
