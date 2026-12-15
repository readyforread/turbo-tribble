# FlashVault — маркетплейс калибровок ЭБУ (Telegram Mini App + веб)

Самообслуживаемый архив авторских и заводских прошивок ЭБУ: поиск по SW/HW,
подбор по сток-дампу (SHA-256 + ASCII-сканер), корзина с лояльностью,
Robokassa-оплата, ограниченная выдача файлов (2 попытки / 24 часа) и
админ-консоль с телеметрией PostgreSQL.

## Стек

| Слой        | Технологии                                       |
| ----------- | ------------------------------------------------ |
| Frontend    | Next.js 16 (App Router), React 19, CSS Modules   |
| API         | Next.js Route Handlers, Zod-валидация            |
| БД          | PostgreSQL 16+ (`pg_trgm`, `uuid-ossp`), Drizzle ORM |
| Auth        | Telegram WebApp HMAC-SHA256 `initData`           |
| Payments    | Robokassa (ResultURL SHA-256, sandbox-режим)     |
| Deploy      | Docker Compose (PostgreSQL + App + nginx)        |

## Быстрый старт

### Docker Compose (боевой вариант)

```bash
cp .env.example .env            # заполнить секреты
docker compose up -d --build
# сайт: http://localhost  (nginx → app:3000, PostgreSQL инициализируется из db/schema.sql)
```

### Локально без Docker

```bash
# 1. PostgreSQL 16+ с расширениями pg_trgm и uuid-ossp
createdb flashvault
psql flashvault -f db/schema.sql

# 2. Переменные окружения и зависимости
cp .env.example .env            # указать реальный DATABASE_URL
npm ci

# 3. Прод-сборка и запуск
npm run build
npm start                       # http://localhost:3000
```

При первом обращении приложение само засеивает демо-каталог
(13 марок, 23 стока, 45 тюнов, 8 калибровщиков, комментарии и заказы) —
`ensureSeededOnce()` выполняет `seedDatabase()` и `upgradeCatalogCommunity()`.

## Режимы без внешних ключей

Приложение полностью работает в песочнице без Telegram- и платёжных ключей:

- **Telegram**: нет `TELEGRAM_BOT_TOKEN` → авторизуется демо-мастер
  `@master_diag_77` (админ), уведомления бота сохраняются со статусом
  `simulated`.
- **Robokassa**: нет учётных данных или `ROBOKASSA_IS_TEST=1` → платёжные URL
  подписываются локально, а `POST /api/orders/[id]/simulate-pay` имитирует
  кассу и выдаёт токен скачивания (в боевом режиме endpoint отключён: 403).

Боевая эксплуатация: задайте `TELEGRAM_BOT_TOKEN`, `STRICT_TELEGRAM_AUTH=true`,
`ADMIN_TELEGRAM_IDS`, реквизиты Robokassa и `ROBOKASSA_IS_TEST=0`.

## Переменные окружения

См. [`.env.example`](.env.example) — там же комментарии к каждой переменной:
`DATABASE_URL`, `FIRMWARES_STORAGE_DIR`, `REQUESTS_STORAGE_DIR`,
`USE_X_ACCEL_REDIRECT`, `TELEGRAM_*`, `ADMIN_TELEGRAM_IDS`,
`STRICT_TELEGRAM_AUTH`, `ROBOKASSA_*`.

## Структура

```
src/
├── app/
│   ├── page.tsx                # главная: фасеты каталога (кеш 60 с) + SSR-оболочка
│   ├── layout.tsx              # metadata, viewport, глобальные стили
│   └── api/                    # Route Handlers
│       ├── tunes/              # search (pg_trgm), suggest, [id]
│       ├── stocks/             # match (SHA-256 + ASCII), parse-log, sample/*
│       ├── orders/             # create, my, [id], simulate-pay (sandbox)
│       ├── download/[token]    # SELECT FOR UPDATE, лимит попыток, 410 Gone
│       ├── comments/           # отзывы, helpful-vote
│       ├── requests/           # заявки на редкий софт
│       ├── auth/telegram/      # проверка initData (HMAC-SHA256)
│       ├── bot/messages/       # журнал уведомлений бота
│       └── admin/              # телеметрия БД, dry-run импорт архива
├── components/                 # UI: каталог, сравнение, чекаут, консоль и т.д.
├── db/                         # drizzle schema.ts, seed-data.ts, seed-community.ts
└── lib/                        # нормализация ID, ASCII-regex, Robokassa, TWA, хранилище
db/schema.sql                   # DDL (13 таблиц, GIN-индексы pg_trgm)
nginx/nginx.conf                # X-Accel-Redirect для выдачи больших .bin
scripts/import_archive.py       # CLI-импорт архива 15 000 пар сток+тюн
```

## Ключевые свойства

- **Поиск** по SW/HW/калибровочным ID: триграммные GIN-индексы, нормализация
  (`0281-031-482` ≡ `0281031482`), подстрока `ILIKE '%…%'` < 10 мс.
- **Подбор по стоку**: потоковый SHA-256 (точное совпадение) + ASCII-сканер
  идентификаторов Bosch/VAG/Mercedes/Denso/… для «побитых» дампов.
- **Выдача файлов**: одноразовые UUID-токены, `SELECT FOR UPDATE`,
  жёсткий лимит 2 скачивания / 24 ч, аудит в `download_logs`,
  опционально X-Accel-Redirect (nginx `internal;`).
- **Лояльность**: скидка по числу покупок, фиксация цены на момент заказа.
- **Главная страница**: данные каталога кешируются (`unstable_cache`, 60 с) —
  агрегаты и анализ нулей не выполняются на каждый хит.

## Команды

```bash
npm run dev        # разработка на :3000
npm run build      # прод-сборка (включает typecheck + eslint)
npm start          # запуск прод-сервера
npm run lint       # eslint
npm run typecheck  # tsc --noEmit
npx drizzle-kit push   # синхронизация src/db/schema.ts с БД
```

## Тестовые сценарии

- `GET /api/stocks/sample/{exact|padded|rare}` — дампы для проверки матчера;
- `POST /api/stocks/match` — загрузка .bin → SHA-256 / ASCII-подбор;
- `POST /api/orders/create` → `POST /api/orders/{id}/simulate-pay` →
  `GET /api/download/{token}` — полный цикл покупки в песочнице.
