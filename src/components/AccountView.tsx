"use client";

import { useCallback, useEffect, useState } from "react";
import {
  BadgeCheck, BookOpen, Check, ChevronRight, Eye, EyeOff, Loader2, MapPin,
  Pencil, RotateCcw, Save, Shield, ShoppingBag, Star, Wrench, X,
} from "lucide-react";
import {
  formatDateTimeRu,
  formatMonthYear,
  formatPriceRub,
  initials,
  LOYALTY_TIERS,
  pluralRu,
  type AccountProfileDTO,
  type AccountStatsDTO,
  type CalibratorSummary,
  type CommentDTO,
  type LoyaltySummary,
  type UserProfileDTO,
} from "@/lib/format";
import {
  clientModeStore, compareStore, favorites as favStore, garage as garageStore,
  myTools, searchHistory, tuneNotes, useStore,
} from "@/lib/local-store";
import { hapticImpact } from "@/lib/twa";
import { CalibratorAvatar } from "./CalibratorAvatar";
import styles from "./AccountView.module.css";

interface ProfileResponse {
  user: AccountProfileDTO;
  stats: AccountStatsDTO;
  loyalty: LoyaltySummary;
  reviews: (CommentDTO & { tuneId: number | null; calibratorId: number | null })[];
}

interface AccountViewProps {
  telegramUser: UserProfileDTO | null;
  onToast: (msg: string, tone?: "ok" | "error") => void;
  onOpenCalibrator: (id: number) => void;
  onOpenDoc: (key: string) => void;
  onGoCatalog: () => void;
  onGoPurchases: () => void;
}

export function AccountView({
  telegramUser, onToast, onOpenCalibrator, onOpenDoc, onGoCatalog, onGoPurchases,
}: AccountViewProps) {
  const [data, setData] = useState<ProfileResponse | null>(null);
  const [calibrators, setCalibrators] = useState<CalibratorSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    workshopName: "", city: "", phone: "", email: "",
    notifyOrders: true, notifyReplies: true,
  });

  const favorites = useStore(favStore);
  const notes = useStore(tuneNotes);
  const presets = useStore(garageStore);
  const tools = useStore(myTools);
  const compare = useStore(compareStore);
  const clientMode = useStore(clientModeStore);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [profileRes, calRes] = await Promise.all([
        fetch("/api/profile", { cache: "no-store" }),
        fetch("/api/calibrators", { cache: "no-store" }),
      ]);
      if (profileRes.ok) {
        const profile = (await profileRes.json()) as ProfileResponse;
        setData(profile);
        setForm({
          workshopName: profile.user.workshopName ?? "",
          city: profile.user.city ?? "",
          phone: profile.user.phone ?? "",
          email: profile.user.email ?? "",
          notifyOrders: profile.user.notifyOrders,
          notifyReplies: profile.user.notifyReplies,
        });
      }
      if (calRes.ok) {
        setCalibrators(((await calRes.json()).calibrators ?? []) as CalibratorSummary[]);
      }
    } catch {
      onToast("Не удалось загрузить кабинет", "error");
    } finally {
      setLoading(false);
    }
  }, [onToast]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await load();
      if (cancelled) return;
    })();
    return () => {
      cancelled = true;
    };
  }, [load]);

  async function save() {
    setSaving(true);
    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setEditing(false);
      hapticImpact("light");
      onToast("Профиль сохранён");
      await load();
    } catch {
      onToast("Не удалось сохранить профиль", "error");
    } finally {
      setSaving(false);
    }
  }

  function resetLocal() {
    favStore.set([]);
    garageStore.set([]);
    tuneNotes.set({});
    myTools.clear();
    compareStore.clear();
    searchHistory.clear();
    clientModeStore.set({ enabled: false, markupType: "fixed", markupValue: 8000, hidePrice: false });
    try {
      localStorage.removeItem("fv:helped_reviews");
      localStorage.removeItem("fv:client_mode");
    } catch {
      // ignore
    }
    hapticImpact("medium");
    onToast("Локальные данные сброшены");
  }

  const name = data
    ? [data.user.firstName, data.user.lastName].filter(Boolean).join(" ")
    : telegramUser
      ? [telegramUser.firstName, telegramUser.lastName].filter(Boolean).join(" ")
      : "Мастер";

  if (loading && !data) {
    return (
      <div className="fv-panel flex items-center justify-center gap-2 py-14 text-sm fv-muted">
        <Loader2 size={17} className="animate-spin" /> Загружаем кабинет…
      </div>
    );
  }

  const loyalty = data?.loyalty;
  const stats = data?.stats;

  return (
    <div className={styles.wrap}>
      <section className={`fv-panel ${styles.hero}`}>
        <div className={styles.heroMain}>
          <span className={styles.avatar} aria-hidden="true">{initials(name)}</span>
          <div className={styles.identity}>
            <h1>{name}</h1>
            <p className={styles.sub}>
              {data?.user.username ? `@${data.user.username}` : "Telegram-аккаунт"}
              {data?.user.workshopName ? ` · ${data.user.workshopName}` : ""}
              {data?.user.city ? ` · ${data.user.city}` : ""}
            </p>
            <div className={styles.badges}>
              <span className={styles.badge} data-tone="accent">
                <Shield size={11} /> {data?.user.role === "admin" ? "Администратор" : "Кабинет мастера"}
              </span>
              {data?.user.isTelegramVerified && (
                <span className={styles.badge} data-tone="ok"><BadgeCheck size={11} /> Telegram подтверждён</span>
              )}
              {data && <span className={styles.badge}>с {formatMonthYear(data.user.createdAt)}</span>}
            </div>
          </div>
          <div className={styles.heroActions}>
            <button type="button" className="fv-secondary" onClick={() => setEditing((v) => !v)}>
              {editing ? <X size={15} /> : <Pencil size={15} />}
              {editing ? "Отмена" : "Редактировать"}
            </button>
            <button
              type="button"
              className="fv-icon"
              aria-pressed={clientMode.enabled}
              title={clientMode.enabled ? "Выключить режим при клиенте" : "Включить режим при клиенте"}
              style={clientMode.enabled ? { color: "var(--fv-warn-text)", background: "var(--fv-warn-bg)" } : undefined}
              onClick={() => {
                clientModeStore.update((c) => ({ ...c, enabled: !c.enabled }));
                hapticImpact("light");
                onToast(clientMode.enabled ? "Режим при клиенте выключен" : "Режим при клиенте включён");
              }}
            >
              {clientMode.enabled ? <EyeOff size={17} /> : <Eye size={17} />}
            </button>
          </div>
        </div>

        {loyalty && (
          <div className={styles.loyalty}>
            <div className={styles.loyaltyHead}>
              <span>
                Уровень <strong>{loyalty.tier.name}</strong>
                {loyalty.tier.discountPct > 0 && (
                  <em className={styles.discount}>−{loyalty.tier.discountPct}%</em>
                )}
              </span>
              <span className="fv-muted text-xs">
                {loyalty.nextTier
                  ? `до «${loyalty.nextTier.name}» ещё ${formatPriceRub(loyalty.remainingToNextRub)}`
                  : "максимальная скидка"}
              </span>
            </div>
            <div className={styles.progress}>
              <i style={{ width: `${loyalty.progressPct}%` }} />
            </div>
            <div className={styles.tiers}>
              {LOYALTY_TIERS.map((t) => (
                <span key={t.id} data-active={t.id === loyalty.tier.id || undefined}>
                  {t.name} {t.discountPct > 0 ? `−${t.discountPct}%` : "0%"}
                  {t.minAmountRub > 0 ? ` · от ${formatPriceRub(t.minAmountRub)}` : ""}
                </span>
              ))}
            </div>
          </div>
        )}
      </section>

      {editing && (
        <section className={`fv-panel ${styles.edit}`}>
          <h2>Профиль мастерской</h2>
          <div className={styles.formGrid}>
            <label>
              <span>Название мастерской</span>
              <input
                value={form.workshopName}
                onChange={(e) => setForm((f) => ({ ...f, workshopName: e.target.value }))}
                placeholder="Гараж 77"
                maxLength={120}
              />
            </label>
            <label>
              <span>Город</span>
              <input
                value={form.city}
                onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
                placeholder="Москва"
                maxLength={80}
              />
            </label>
            <label>
              <span>Телефон для связи</span>
              <input
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                placeholder="+7 900 000-00-00"
                maxLength={32}
                inputMode="tel"
              />
            </label>
            <label>
              <span>E-mail для документов</span>
              <input
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="master@example.ru"
                maxLength={160}
                inputMode="email"
              />
            </label>
          </div>
          <div className={styles.checks}>
            <label>
              <input
                type="checkbox"
                checked={form.notifyOrders}
                onChange={(e) => setForm((f) => ({ ...f, notifyOrders: e.target.checked }))}
              />
              <span>Присылать чек и ссылку на файл в Telegram</span>
            </label>
            <label>
              <input
                type="checkbox"
                checked={form.notifyReplies}
                onChange={(e) => setForm((f) => ({ ...f, notifyReplies: e.target.checked }))}
              />
              <span>Уведомлять об ответах по заявкам</span>
            </label>
          </div>
          <div className={styles.editFoot}>
            <span className="text-[11.5px] fv-muted">
              Эти данные видит только поддержка — в каталоге они не публикуются.
            </span>
            <button type="button" className="fv-primary" disabled={saving} onClick={() => void save()}>
              {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
              Сохранить
            </button>
          </div>
        </section>
      )}

      {stats && (
        <section className={styles.stats} aria-label="Статистика кабинета">
          <button type="button" onClick={onGoPurchases}>
            <strong>{stats.paidCount}</strong>
            <span>оплачено файлов</span>
          </button>
          <div>
            <strong>{formatPriceRub(stats.totalSpentRub)}</strong>
            <span>сумма покупок</span>
          </div>
          <div>
            <strong>{stats.ordersTotal}</strong>
            <span>всего заказов</span>
          </div>
          <div>
            <strong>{stats.requests}</strong>
            <span>заявок на подбор</span>
          </div>
          <button type="button" onClick={onGoCatalog}>
            <strong>{favorites.length}</strong>
            <span>в избранном</span>
          </button>
          <div>
            <strong>{stats.reviews}</strong>
            <span>моих отзывов</span>
          </div>
        </section>
      )}

      <div className={styles.columns}>
        <section className={`fv-panel ${styles.panel}`}>
          <div className={styles.panelHead}>
            <h2><Star size={14} /> Мои отзывы</h2>
            <button type="button" className={styles.link} onClick={onGoPurchases}>к покупкам</button>
          </div>
          {data && data.reviews.length > 0 ? (
            <ul className={styles.reviews}>
              {data.reviews.map((r) => (
                <li key={r.id}>
                  <div className={styles.reviewTop}>
                    <span className={styles.stars}>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <Star key={n} size={11} fill={n <= r.rating ? "currentColor" : "none"} />
                      ))}
                    </span>
                    {r.isVerifiedPurchase && <span className={styles.verified}>покупка подтверждена</span>}
                    <span className={styles.reviewDate}>{formatDateTimeRu(r.createdAt)}</span>
                  </div>
                  <p>{r.body}</p>
                  <div className={styles.reviewFoot}>
                    {r.tuneId ? `файл #${r.tuneId}` : "о калибровщике"} · полезно {r.helpfulCount}
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className={styles.empty}>
              Вы ещё не оставляли отзывов. После покупки можно рассказать, как файл встал — это помогает другим мастерам.
            </p>
          )}
        </section>

        <section className={`fv-panel ${styles.panel}`}>
          <div className={styles.panelHead}>
            <h2><Wrench size={14} /> Калибровщики</h2>
            <span className="text-[11.5px] fv-muted">{calibrators.length} профилей</span>
          </div>
          <ul className={styles.calibrators}>
            {calibrators.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => onOpenCalibrator(c.id)}>
                  <span className={styles.calAvatar} aria-hidden="true">
                    <CalibratorAvatar slug={c.slug} handle={c.fullName} size={32} />
                  </span>
                  <span className={styles.calInfo}>
                    <span className={styles.calName}>
                      {c.fullName}
                      {c.isVerified && <BadgeCheck size={12} className="fv-accent" />}
                    </span>
                    <span className={styles.calMeta}>
                      <MapPin size={10} /> {c.city} · {c.tunesCount} {pluralRu(c.tunesCount, "файл", "файла", "файлов")}
                    </span>
                  </span>
                  <span className={styles.calRating}>
                    <Star size={11} fill="currentColor" />
                    {c.rating ? c.rating.toFixed(1) : "—"}
                    <em>{c.reviewsCount}</em>
                  </span>
                  <ChevronRight size={14} className="fv-muted" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className={styles.columns}>
        <section className={`fv-panel ${styles.panel}`}>
          <div className={styles.panelHead}>
            <h2><ShoppingBag size={14} /> Рабочее место</h2>
            <span className="text-[11.5px] fv-muted">хранится в этом браузере</span>
          </div>
          <dl className={styles.workspace}>
            <div><dt>Избранные файлы</dt><dd>{favorites.length}</dd></div>
            <div><dt>Подборы в гараже</dt><dd>{presets.length}</dd></div>
            <div><dt>Личные заметки</dt><dd>{Object.keys(notes).length}</dd></div>
            <div><dt>Загрузчики в арсенале</dt><dd>{tools.length}</dd></div>
            <div><dt>В сравнении</dt><dd>{compare.length}</dd></div>
            <div>
              <dt>Режим при клиенте</dt>
              <dd className={styles.clientModeCell}>
                <span className={clientMode.enabled ? undefined : "fv-muted"}>
                  {clientMode.enabled ? "включён" : "выключен"}
                </span>
                <label className={styles.hidePrices}>
                  <input
                    type="checkbox"
                    checked={clientMode.hidePrice}
                    onChange={(e) => clientModeStore.update((c) => ({ ...c, hidePrice: e.target.checked }))}
                    disabled={!clientMode.enabled}
                  />
                  <span>цены скрыть</span>
                </label>
              </dd>
            </div>
          </dl>
          <div className={styles.workspaceFoot}>
            <button type="button" className="fv-secondary" onClick={resetLocal}>
              <RotateCcw size={14} /> Сбросить локальные данные
            </button>
            <button type="button" className="fv-secondary" onClick={onGoCatalog}>
              <Check size={14} /> Перейти в каталог
            </button>
          </div>
        </section>

        <section className={`fv-panel ${styles.panel}`}>
          <div className={styles.panelHead}>
            <h2><BookOpen size={14} /> Документы и помощь</h2>
          </div>
          <div className={styles.docs}>
            {[
              ["refund", "Возврат средств"],
              ["certificate", "Проверить сертификат"],
              ["support", "Техподдержка"],
              ["custom", "Калибровка на заказ"],
              ["offer", "Оферта"],
              ["privacy", "Обработка данных"],
            ].map(([key, label]) => (
              <button key={key} type="button" onClick={() => onOpenDoc(key)}>
                {label} <ChevronRight size={13} />
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
