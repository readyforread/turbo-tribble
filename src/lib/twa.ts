"use client";

interface TelegramWebAppInstance {
  initData?: string;
  colorScheme?: "light" | "dark";
  themeParams?: {
    bg_color?: string;
    secondary_bg_color?: string;
    text_color?: string;
    hint_color?: string;
    link_color?: string;
    button_color?: string;
    button_text_color?: string;
  };
  ready: () => void;
  expand: () => void;
  close: () => void;
  openLink: (url: string) => void;
  onEvent?: (event: string, cb: () => void) => void;
  offEvent?: (event: string, cb: () => void) => void;
  HapticFeedback?: {
    impactOccurred: (style: "light" | "medium" | "heavy" | "rigid" | "soft") => void;
    notificationOccurred: (type: "error" | "success" | "warning") => void;
    selectionChanged: () => void;
  };
}

let cachedWebApp: TelegramWebAppInstance | null = null;

export async function initTelegramWebApp(): Promise<{
  inTelegram: boolean;
  initData: string;
  colorScheme: "light" | "dark" | null;
}> {
  if (typeof window === "undefined") {
    return { inTelegram: false, initData: "", colorScheme: null };
  }

  try {
    const mod = await import("@twa-dev/sdk");
    const wa = mod.default as unknown as TelegramWebAppInstance;
    // The SDK also returns a stub in standalone browsers, without native feedback.
    cachedWebApp = wa?.initData ? wa : null;
    if (cachedWebApp) {
      wa.ready();
      wa.expand();
      applyTelegramThemeParams(wa);
      return {
        inTelegram: true,
        initData: wa.initData || "",
        colorScheme: wa.colorScheme === "light" ? "light" : "dark",
      };
    }
  } catch {
    // Graceful standalone web preview outside Telegram WebView
  }
  return { inTelegram: false, initData: "", colorScheme: null };
}

export function applyTelegramThemeParams(wa?: TelegramWebAppInstance | null) {
  if (typeof document === "undefined") return;
  const tp = (wa ?? cachedWebApp)?.themeParams;
  if (!tp || Object.keys(tp).length === 0) return;

  const root = document.documentElement.style;
  if (tp.bg_color) root.setProperty("--tg-theme-bg-color", tp.bg_color);
  if (tp.secondary_bg_color)
    root.setProperty("--tg-theme-secondary-bg-color", tp.secondary_bg_color);
  if (tp.text_color) root.setProperty("--tg-theme-text-color", tp.text_color);
  if (tp.hint_color) root.setProperty("--tg-theme-hint-color", tp.hint_color);
  if (tp.button_color) root.setProperty("--tg-theme-button-color", tp.button_color);
  if (tp.button_text_color)
    root.setProperty("--tg-theme-button-text-color", tp.button_text_color);
}

export function clearTelegramThemeOverrides() {
  if (typeof document === "undefined") return;
  const root = document.documentElement.style;
  [
    "--tg-theme-bg-color",
    "--tg-theme-secondary-bg-color",
    "--tg-theme-text-color",
    "--tg-theme-hint-color",
    "--tg-theme-button-color",
    "--tg-theme-button-text-color",
  ].forEach((k) => root.removeProperty(k));
}

export function getTelegramInitData(): string {
  if (typeof window === "undefined") return "";
  return cachedWebApp?.initData || "";
}

export function getTelegramHeaders(): HeadersInit {
  const initData = getTelegramInitData();
  return initData ? { "x-telegram-init-data": initData } : {};
}

export function hapticImpact(
  style: "light" | "medium" | "heavy" | "rigid" | "soft" = "light"
) {
  try {
    cachedWebApp?.HapticFeedback?.impactOccurred(style);
  } catch {
    // noop
  }
}

export function hapticNotify(type: "success" | "warning" | "error") {
  try {
    cachedWebApp?.HapticFeedback?.notificationOccurred(type);
  } catch {
    // noop
  }
}

export function hapticSelection() {
  try {
    cachedWebApp?.HapticFeedback?.selectionChanged();
  } catch {
    // noop
  }
}

export function openExternalPaymentLink(url: string) {
  if (cachedWebApp?.initData && cachedWebApp.openLink) {
    cachedWebApp.openLink(url);
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}
