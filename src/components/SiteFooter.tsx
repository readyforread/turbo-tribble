"use client";

import { HelpCircle } from "lucide-react";
import { PaymentLogos } from "./PaymentLogos";
import styles from "./SiteFooter.module.css";

interface SiteFooterProps {
  onOpenDoc: (key: string) => void;
  onGoCatalog: () => void;
}

const CLIENT_LINKS: [string, string][] = [
  ["tuning", "Возможности чип-тюнинга"],
  ["results", "Результаты по моделям"],
  ["pricing", "Цены на чип-тюнинг"],
  ["refund", "Условия возврата денежных средств"],
  ["certificate", "Проверить сертификат"],
  ["services", "Дополнительные услуги"],
  ["articles", "Полезные статьи"],
];

const PRO_LINKS: [string, string][] = [
  ["", "Купить прошивки"],
  ["custom", "Калибровка на заказ"],
  ["support", "Техподдержка"],
];

const COMPANY_LINKS: [string, string][] = [
  ["company", "Гарантии и команда"],
  ["cooperation", "Сотрудничество"],
  ["news", "Новости"],
];

const SOCIALS = [
  { id: "vk", label: "VK", glyph: "VK" },
  { id: "yt", label: "YouTube", glyph: "▶" },
  { id: "dzen", label: "Дзен", glyph: "Д" },
  { id: "ok", label: "Одноклассники", glyph: "ОК" },
  { id: "tg", label: "Telegram", glyph: "TG" },
  { id: "wa", label: "WhatsApp", glyph: "WA" },
];

const LEGAL: [string, string][] = [
  ["payment", "Способы оплаты"],
  ["offer", "Оферта"],
  ["privacy", "Политика обработки данных"],
  ["cookies", "Политика в отношении cookie"],
];

function LinkColumn({ title, links, onOpenDoc, onGoCatalog }: {
  title: string;
  links: [string, string][];
  onOpenDoc: (key: string) => void;
  onGoCatalog: () => void;
}) {
  return (
    <div className={styles.block}>
      <h3 className={styles.title}>{title}</h3>
      <ul className={styles.links}>
        {links.map(([key, label]) => (
          <li key={label}>
            <button
              type="button"
              onClick={() => (key ? onOpenDoc(key) : onGoCatalog())}
            >
              {label}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function SiteFooter({ onOpenDoc, onGoCatalog }: SiteFooterProps) {
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <div className={styles.columns}>
          <div className={styles.column}>
            <LinkColumn title="Для клиентов" links={CLIENT_LINKS.slice(0, 3)} onOpenDoc={onOpenDoc} onGoCatalog={onGoCatalog} />
            <LinkColumn title="Для специалистов" links={PRO_LINKS} onOpenDoc={onOpenDoc} onGoCatalog={onGoCatalog} />

            <div className={styles.block}>
              <h3 className={styles.title}>FlashVault в соцсетях</h3>
              <div className={styles.socials}>
                {SOCIALS.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    title={s.label}
                    aria-label={s.label}
                    onClick={() => onOpenDoc("company")}
                  >
                    {s.glyph}
                  </button>
                ))}
              </div>
            </div>

            <div className={styles.block}>
              <h3 className={styles.title}>График работы</h3>
              <ul className={styles.hours}>
                <li>Пн–Пт <span>8:00–20:00</span></li>
                <li>Сб <span>9:00–18:00</span></li>
                <li>Вс <span>9:00–17:00</span></li>
                <li className={styles.hoursNote}>Бот и выдача файлов — круглосуточно</li>
              </ul>
            </div>
          </div>

          <div className={styles.column}>
            <LinkColumn title="Документы и помощь" links={CLIENT_LINKS.slice(3)} onOpenDoc={onOpenDoc} onGoCatalog={onGoCatalog} />
            <LinkColumn title="О компании" links={COMPANY_LINKS} onOpenDoc={onOpenDoc} onGoCatalog={onGoCatalog} />


            <div className={styles.block}>
              <h3 className={styles.title}>Способы оплаты</h3>
              <div className={styles.payments}>
                <PaymentLogos size={2} />
              </div>
              <p className={styles.paymentNote}>
                Платежи обрабатывает Robokassa. Данные карты не попадают на сервер магазина.
              </p>
            </div>
          </div>
        </div>

        <div className={styles.bottom}>
          <div className={styles.disclaimer}>
            <p>
              FlashVault — архив авторских калибровок в зоне калибровок ЭБУ. Файлы предназначены
              для профессионального использования мастером, имеющим оборудование и допуск к
              работе с блоками управления. Установка калибровок в обход требований
              законодательства о техническом регулировании не допускается.
            </p>
            <p className={styles.copy}>
              © 2019–2026 FlashVault. Все права защищены.
            </p>
            <ul className={styles.legal}>
              {LEGAL.map(([key, label]) => (
                <li key={key}>
                  <button type="button" onClick={() => onOpenDoc(key)}>{label}</button>
                </li>
              ))}
            </ul>
          </div>
          <button type="button" className={styles.help} onClick={() => onOpenDoc("support")} aria-label="Помощь">
            <HelpCircle size={20} />
          </button>
        </div>
      </div>
    </footer>
  );
}
