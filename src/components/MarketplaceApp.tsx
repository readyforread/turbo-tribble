"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Cpu, Eye, EyeOff, Moon, Search, Settings, ShoppingBag, Sun, Upload, UserRound,
} from "lucide-react";
import {
  ALLOWED_FIRMWARE_EXTENSIONS,
  type CustomRequestDTO,
  type FirmwareTuneDTO,
  type LoyaltySummary,
  type OrderDTO,
  type UserProfileDTO,
} from "@/lib/format";
import {
  clearTelegramThemeOverrides,
  getTelegramHeaders,
  hapticImpact,
  hapticNotify,
  hapticSelection,
  initTelegramWebApp,
} from "@/lib/twa";
import { triggerProtectedDownload } from "@/lib/download-client";
import { clientModeStore, fileDropBus, searchBus, useStore } from "@/lib/local-store";
import { Catalog, type CatalogData } from "./Catalog";
import { StockMatcherPanel } from "./StockMatcherPanel";
import { CheckoutModal, type CheckoutSelection } from "./CheckoutModal";
import { CustomRequestModal, type CustomRequestPrefill } from "./CustomRequestModal";
import { PurchasesView } from "./PurchasesView";
import { SystemConsoleView } from "./SystemConsoleView";
import { FirmwareDetailModal } from "./FirmwareDetailModal";
import { LogParserModal } from "./LogParserModal";
import { CompareDock, CompareModal } from "./CompareModal";
import { AccountView } from "./AccountView";
import { SiteFooter } from "./SiteFooter";
import { InfoModal } from "./InfoModal";
import { CalibratorModal } from "./CalibratorModal";
import type { OwnedTuneInfo } from "./FirmwareCard";
import styles from "./MarketplaceApp.module.css";

const navigation = [
  { id: "search", label: "Каталог", short: "Каталог", icon: Search },
  { id: "stock", label: "Подбор по стоку", short: "Сток .bin", icon: Cpu },
  { id: "purchases", label: "Покупки", short: "Покупки", icon: ShoppingBag },
  { id: "account", label: "Кабинет", short: "Кабинет", icon: UserRound },
  { id: "system", label: "Система", short: "Система", icon: Settings },
] as const;

type MainTab = (typeof navigation)[number]["id"];
type Toast = { text: string; tone: "ok" | "error" };

function Wordmark() {
  return (
    <>
      <svg viewBox="0 0 38 38" width="34" height="34" fill="none" aria-hidden="true">
        <path d="M5 10 10 5H33V28L28 33H5V10Z" stroke="currentColor" strokeWidth="2.5" />
        <path d="M13 1V5M19 1V5M25 1V5M13 33V37M19 33V37M25 33V37M1 13H5M1 19H5M1 25H5M33 13H37M33 19H37M33 25H37" stroke="currentColor" strokeWidth="2.5" />
        <path d="M19.4 9H27L20.5 17H26.6L13.5 30L17.3 21H11L19.4 9Z" fill="currentColor" />
      </svg>
      FlashVault
    </>
  );
}

export function MarketplaceApp(catalog: CatalogData) {
  const [tab, setTab] = useState<MainTab>("search");
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const [user, setUser] = useState<UserProfileDTO | null>(null);
  const [orders, setOrders] = useState<OrderDTO[]>([]);
  const [loyalty, setLoyalty] = useState<LoyaltySummary | null>(null);
  const [requests, setRequests] = useState<CustomRequestDTO[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [checkout, setCheckout] = useState<CheckoutSelection | null>(null);
  const [inspected, setInspected] = useState<FirmwareTuneDTO | null>(null);
  const [logParser, setLogParser] = useState<{ open: boolean; text: string }>({ open: false, text: "" });
  const [compareOpen, setCompareOpen] = useState(false);
  const [calibratorId, setCalibratorId] = useState<number | null>(null);
  const [infoDoc, setInfoDoc] = useState<string | null>(null);
  const [request, setRequest] = useState<CustomRequestPrefill | null>(null);
  const [globalDrag, setGlobalDrag] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const dragDepth = useRef(0);

  const clientMode = useStore(clientModeStore);

  const showToast = useCallback((text: string, tone: Toast["tone"] = "ok") => {
    setToast({ text, tone });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2700);
  }, []);

  const refreshOrders = useCallback(async () => {
    setOrdersLoading(true);
    try {
      const options = { headers: getTelegramHeaders(), cache: "no-store" } as const;
      const [ordRes, reqRes] = await Promise.all([
        fetch("/api/orders/my", options),
        fetch("/api/requests?scope=mine", options),
      ]);
      if (ordRes.ok) {
        const d = await ordRes.json();
        setOrders(d.orders ?? []);
        if (d.loyalty) setLoyalty(d.loyalty);
      }
      if (reqRes.ok) setRequests((await reqRes.json()).requests ?? []);
    } catch {
      showToast("Не удалось обновить покупки. Проверьте соединение.", "error");
    } finally {
      setOrdersLoading(false);
    }
  }, [showToast]);

  // A found identifier inside a binary dump or log parser jumps straight back to catalog.
  useEffect(() => searchBus.subscribe(() => setTab("search")), []);

  // Open ?tune=ID deep link if present on first load
  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    const tuneIdRaw = sp.get("tune");
    if (!tuneIdRaw || !/^\d+$/.test(tuneIdRaw)) return;
    let active = true;
    fetch(`/api/tunes/${tuneIdRaw}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (active && d?.tune) setInspected(d.tune as FirmwareTuneDTO);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  // Global drag-and-drop for firmware binaries from any tab
  useEffect(() => {
    function hasFiles(e: DragEvent) {
      return Boolean(e.dataTransfer?.types && Array.from(e.dataTransfer.types).includes("Files"));
    }
    function onEnter(e: DragEvent) {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepth.current += 1;
      setGlobalDrag(true);
    }
    function onOver(e: DragEvent) {
      if (!hasFiles(e)) return;
      e.preventDefault();
    }
    function onLeave(e: DragEvent) {
      if (!hasFiles(e)) return;
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setGlobalDrag(false);
    }
    function onDrop(e: DragEvent) {
      if (!hasFiles(e)) return;
      e.preventDefault();
      dragDepth.current = 0;
      setGlobalDrag(false);
      const file = e.dataTransfer?.files?.[0];
      if (!file) return;
      const okExt = ALLOWED_FIRMWARE_EXTENSIONS.some((ext) => file.name.toLowerCase().endsWith(ext));
      if (!okExt) {
        showToast("Перетащите файл прошивки (.bin, .ori, .mpc, .fls…)", "error");
        return;
      }
      setTab("stock");
      fileDropBus.emit(file);
    }
    window.addEventListener("dragenter", onEnter);
    window.addEventListener("dragover", onOver);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragenter", onEnter);
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [showToast]);

  useEffect(() => {
    let active = true;
    (async () => {
      const twa = await initTelegramWebApp();
      if (!active) return;
      if (twa.colorScheme) {
        setTheme(twa.colorScheme);
        document.documentElement.dataset.theme = twa.colorScheme;
      }
      try {
        const response = await fetch("/api/auth/telegram", {
          method: "POST",
          headers: { "Content-Type": "application/json", ...getTelegramHeaders() },
          body: JSON.stringify({ initData: twa.initData }),
        });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (!active) return;
        setUser(data.user);
        await refreshOrders();
      } catch {
        if (active) showToast("Не удалось войти в аккаунт Telegram", "error");
      }
    })();
    return () => {
      active = false;
      window.clearTimeout(toastTimer.current);
    };
  }, [refreshOrders, showToast]);

  const ownedMap = useMemo(() => {
    const map: Record<number, OwnedTuneInfo> = {};
    for (const o of orders) {
      if (o.status !== "paid") continue;
      const prev = map[o.tune.id];
      const activeUrl = o.downloadToken?.isAvailable ? o.downloadToken.downloadUrl : null;
      const rem = o.downloadToken?.isAvailable ? o.downloadToken.remainingDownloads : 0;
      if (!prev || (!prev.activeDownloadUrl && activeUrl)) {
        map[o.tune.id] = { orderId: o.id, activeDownloadUrl: activeUrl, remainingDownloads: rem };
      }
    }
    return map;
  }, [orders]);

  const go = (next: MainTab) => {
    setTab(next);
    hapticSelection();
    window.scrollTo({ top: 0, behavior: "instant" });
    if (next === "purchases") void refreshOrders();
  };

  const toggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    clearTelegramThemeOverrides();
    document.documentElement.dataset.theme = next;
    setTheme(next);
    hapticSelection();
  };

  const toggleClientMode = () => {
    const next = !clientMode.enabled;
    clientModeStore.update((curr) => ({ ...curr, enabled: next }));
    hapticSelection();
    showToast(next ? "Режим при клиенте включён" : "Режим при клиенте выключен");
  };

  const openInspect = (tune: FirmwareTuneDTO) => {
    setInspected(tune);
    const sp = new URLSearchParams(window.location.search);
    sp.set("tune", String(tune.tuneId));
    window.history.replaceState(null, "", `?${sp.toString()}`);
  };

  const closeInspect = () => {
    setInspected(null);
    const sp = new URLSearchParams(window.location.search);
    sp.delete("tune");
    const qs = sp.toString();
    window.history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
  };

  const handleDownloadOwned = async (info: OwnedTuneInfo, tune: FirmwareTuneDTO) => {
    if (!info.activeDownloadUrl) {
      go("purchases");
      return;
    }
    try {
      const res = await triggerProtectedDownload(info.activeDownloadUrl, tune.fileName);
      if (res.ok) {
        showToast(`Файл скачан. Осталось попыток: ${res.remaining ?? 0}`, "ok");
        hapticNotify("success");
      } else {
        showToast(res.error || "Ссылка недоступна", "error");
        hapticNotify("error");
      }
      await refreshOrders();
    } catch {
      showToast("Ошибка сети при скачивании", "error");
    }
  };

  const handleRebuyTune = async (tuneId: number) => {
    const local = catalog.initialTunes.find((t) => t.tuneId === tuneId);
    if (local) {
      setCheckout({ tune: local });
      return;
    }
    try {
      const res = await fetch(`/api/tunes/${tuneId}`, { cache: "no-store" });
      if (!res.ok) throw new Error();
      const d = await res.json();
      if (d.tune) setCheckout({ tune: d.tune });
    } catch {
      showToast("Не удалось открыть прошивку", "error");
    }
  };

  const buy = (tune: FirmwareTuneDTO) => setCheckout({ tune });
  const activeCount = orders.filter((order) => order.downloadToken?.isAvailable).length;
  const discountPct = loyalty?.tier.discountPct ?? 0;
  const isAdmin = user?.role === "admin";
  const blocked = Boolean(
    checkout || request || inspected || logParser.open || compareOpen ||
    calibratorId !== null || infoDoc !== null
  );

  return (
    <>
      <header className={styles.bar}>
        <div className={`${styles.container} ${styles.topline}`}>
          <button className={styles.brand} onClick={() => go("search")} type="button">
            <Wordmark />
          </button>
          <nav className={styles.navigation} aria-label="Основная навигация">
            {navigation.map(({ id, label, short, icon: Icon }) => {
              if (id === "system" && (!isAdmin || clientMode.enabled)) return null;
              return (
                <button
                  key={id}
                  type="button"
                  aria-current={tab === id ? "page" : undefined}
                  onClick={() => go(id)}
                >
                  <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
                  <span className={styles.large}>{label}</span>
                  <span className={styles.small}>{short}</span>
                  {id === "purchases" && activeCount > 0 && (
                    <span className={styles.count} aria-label={`Доступно для скачивания: ${activeCount}`}>{activeCount}</span>
                  )}
                </button>
              );
            })}
          </nav>
          <div className={styles.tools}>
            <span className={styles.status}>
              Автовыдача 24/7
              {discountPct > 0 && !clientMode.enabled && (
                <em className={styles.tierBadge}>−{discountPct}%</em>
              )}
            </span>
            <button
              type="button"
              className="fv-icon"
              aria-pressed={clientMode.enabled}
              style={clientMode.enabled ? { color: "var(--fv-warn-text)", background: "var(--fv-warn-bg)" } : undefined}
              onClick={toggleClientMode}
              title={clientMode.enabled ? "Выключить режим при клиенте" : "Режим при клиенте (показывать розничную цену)"}
              aria-label="Режим при клиенте"
            >
              {clientMode.enabled ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
            <button
              type="button"
              onClick={toggleTheme}
              className="fv-icon"
              aria-label={theme === "dark" ? "Переключить на светлую тему" : "Переключить на тёмную тему"}
            >
              {theme === "dark" ? <Sun size={19} /> : <Moon size={18} />}
            </button>
          </div>
        </div>

      </header>

      <main className={`${styles.main} ${styles.container}`}>
        <Suspense fallback={null}>
          <Catalog
            {...catalog}
            visible={tab === "search"}
            blocked={blocked}
            ownedMap={ownedMap}
            clientMode={clientMode}
            discountPct={discountPct}
            onStock={() => go("stock")}
            onOpenLogParser={(text = "") => setLogParser({ open: true, text })}
            onBuy={buy}
            onInspect={openInspect}
            onOpenCalibrator={setCalibratorId}
            onDownloadOwned={handleDownloadOwned}
            onOpenRequest={setRequest}
            onToast={showToast}
          />
        </Suspense>
        {tab === "stock" && (
          <StockMatcherPanel
            onBuy={buy}
            onInspect={openInspect}
            onOpenCalibrator={setCalibratorId}
            onOpenRequest={setRequest}
            onCopyToast={showToast}
            onDownloadOwned={handleDownloadOwned}
            ownedMap={ownedMap}
            clientMode={clientMode}
            discountPct={discountPct}
          />
        )}
        {tab === "purchases" && (
          <PurchasesView
            orders={orders}
            requests={requests}
            loyalty={loyalty}
            loading={ordersLoading}
            onRefresh={refreshOrders}
            onResumeOrder={(order) => setCheckout({ order })}
            onRebuyTune={(id) => void handleRebuyTune(id)}
            onToast={showToast}
            onGoSearch={() => go("search")}
          />
        )}
        {tab === "account" && (
          <AccountView
            telegramUser={user}
            onToast={showToast}
            onOpenCalibrator={setCalibratorId}
            onOpenDoc={setInfoDoc}
            onGoCatalog={() => go("search")}
            onGoPurchases={() => go("purchases")}
          />
        )}
        {tab === "system" && isAdmin && !clientMode.enabled && (
          <SystemConsoleView onToast={showToast} onRequestsChanged={refreshOrders} />
        )}
      </main>

      <SiteFooter onOpenDoc={setInfoDoc} onGoCatalog={() => go("search")} />

      {!blocked && <CompareDock onOpen={() => setCompareOpen(true)} />}

      {globalDrag && tab !== "stock" && (
        <div className={styles.dropOverlay} aria-hidden="true">
          <div className={styles.dropBox}>
            <Upload size={32} className="fv-accent" />
            <strong>Отпустите файл стока (.bin)</strong>
            <span>Авто-подбор по SHA-256 и внутренним идентификаторам</span>
          </div>
        </div>
      )}

      {inspected && (
        <FirmwareDetailModal
          key={inspected.tuneId}
          initialTune={inspected}
          ownedMap={ownedMap}
          discountPct={discountPct}
          onClose={closeInspect}
          onBuy={buy}
          onDownloadOwned={handleDownloadOwned}
          onOpenCalibrator={setCalibratorId}
          onToast={showToast}
        />
      )}
      {calibratorId !== null && (
        <CalibratorModal
          key={calibratorId}
          calibratorId={calibratorId}
          discountPct={discountPct}
          clientMode={clientMode}
          onClose={() => setCalibratorId(null)}
          onBuy={buy}
          onInspect={openInspect}
          onToast={showToast}
        />
      )}
      {infoDoc && (
        <InfoModal key={infoDoc} docKey={infoDoc} onClose={() => setInfoDoc(null)} />
      )}
      {logParser.open && (
        <LogParserModal
          key={logParser.text}
          initialText={logParser.text}
          onClose={() => setLogParser({ open: false, text: "" })}
          onOpenRequest={setRequest}
        />
      )}
      {compareOpen && (
        <CompareModal
          discountPct={discountPct}
          clientMode={clientMode}
          onClose={() => setCompareOpen(false)}
          onBuy={buy}
        />
      )}
      {checkout && (
        <CheckoutModal
          selection={checkout}
          sandboxMode={user?.sandboxMode ?? false}
          onClose={() => setCheckout(null)}
          onOrderUpdated={refreshOrders}
          onGoPurchases={() => go("purchases")}
        />
      )}
      {request && (
        <CustomRequestModal
          open
          prefill={request}
          defaultContact={user?.username ? `@${user.username}` : ""}
          onClose={() => setRequest(null)}
          onSubmitted={() => {
            void refreshOrders();
          }}
        />
      )}
      {toast && <div role="status" className="fv-toast" data-tone={toast.tone}>{toast.text}</div>}
    </>
  );
}
