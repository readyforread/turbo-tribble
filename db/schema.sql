-- =============================================================================
-- FlashVault — PostgreSQL 15+ Schema (Chip-Tuning Self-Service Marketplace)
-- Оптимизировано для ~15 000+ пар «сток + тюн» (~80 ГБ бинарного хранилища)
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. Пользователи Telegram Mini App (авторизация через HMAC-SHA256 initData)
CREATE TABLE IF NOT EXISTS users (
    id                   SERIAL PRIMARY KEY,
    telegram_id          BIGINT NOT NULL UNIQUE,
    username             VARCHAR(128),
    first_name           VARCHAR(128) NOT NULL,
    last_name            VARCHAR(128),
    language_code        VARCHAR(16) DEFAULT 'ru',
    role                 VARCHAR(16) NOT NULL DEFAULT 'buyer'
                         CHECK (role IN ('buyer', 'admin')),
    is_telegram_verified BOOLEAN NOT NULL DEFAULT FALSE,
    workshop_name        VARCHAR(120),
    city                 VARCHAR(80),
    phone                VARCHAR(32),
    email                VARCHAR(160),
    notify_orders        BOOLEAN NOT NULL DEFAULT TRUE,
    notify_replies       BOOLEAN NOT NULL DEFAULT TRUE,
    created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    last_seen_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Справочник марок автомобилей (нормализованный, без дублей BMW / bmw)
CREATE TABLE IF NOT EXISTS brands (
    id      SERIAL PRIMARY KEY,
    name    VARCHAR(100) NOT NULL UNIQUE,
    slug    VARCHAR(100) NOT NULL UNIQUE,
    country VARCHAR(64) NOT NULL DEFAULT 'Germany'
);

-- 3. Модели, поколения и двигатели
CREATE TABLE IF NOT EXISTS models (
    id              SERIAL PRIMARY KEY,
    brand_id        INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
    name            VARCHAR(120) NOT NULL,
    generation      VARCHAR(140) NOT NULL,
    engine_code     VARCHAR(64),
    fuel_type       VARCHAR(32) NOT NULL DEFAULT 'diesel'
                    CHECK (fuel_type IN ('diesel', 'petrol', 'hybrid', 'electric')),
    power_stock_hp  INTEGER,
    torque_stock_nm INTEGER,
    CONSTRAINT uq_models_brand_name_gen UNIQUE (brand_id, name, generation)
);

CREATE INDEX IF NOT EXISTS idx_models_brand_id ON models (brand_id);

-- 4. Типы электронных блоков управления (ЭБУ / ECU)
CREATE TABLE IF NOT EXISTS ecus (
    id           SERIAL PRIMARY KEY,
    vendor       VARCHAR(64) NOT NULL,
    name         VARCHAR(120) NOT NULL UNIQUE,
    family       VARCHAR(64) NOT NULL DEFAULT 'TriCore',
    read_methods TEXT NOT NULL DEFAULT 'PCMflash, BitBox, KTAG'
);

-- 5. Стоковые прошивки (исходные дампы ЭБУ)
CREATE TABLE IF NOT EXISTS stocks (
    id                 SERIAL PRIMARY KEY,
    model_id           INTEGER NOT NULL REFERENCES models(id) ON DELETE CASCADE,
    ecu_id             INTEGER NOT NULL REFERENCES ecus(id) ON DELETE RESTRICT,
    sw_raw             VARCHAR(128) NOT NULL,
    sw_norm            VARCHAR(128) NOT NULL,
    hw_raw             VARCHAR(128) NOT NULL,
    hw_norm            VARCHAR(128) NOT NULL,
    cal_id             VARCHAR(128),
    stock_sha256       CHAR(64) NOT NULL UNIQUE,
    file_size_bytes    BIGINT NOT NULL CHECK (file_size_bytes > 0),
    display_size_bytes BIGINT NOT NULL CHECK (display_size_bytes > 0),
    file_name          VARCHAR(255) NOT NULL,
    file_path          VARCHAR(512) NOT NULL,
    notes              TEXT,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Обязательные триграммные GIN-индексы pg_trgm для поиска подстроки ILIKE '%523456%' < 10 мс
CREATE INDEX IF NOT EXISTS idx_stocks_sw_norm_trgm ON stocks USING gin (sw_norm gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_stocks_hw_norm_trgm ON stocks USING gin (hw_norm gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_stocks_cal_id_trgm  ON stocks USING gin (cal_id gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_stocks_sw_norm_btree ON stocks (sw_norm);
CREATE INDEX IF NOT EXISTS idx_stocks_hw_norm_btree ON stocks (hw_norm);
CREATE INDEX IF NOT EXISTS idx_stocks_model_id     ON stocks (model_id);
CREATE INDEX IF NOT EXISTS idx_stocks_ecu_id       ON stocks (ecu_id);

-- 5.1 Калибровщики (сообщество архива: профили, отзывы и привязка тюнов)
CREATE TABLE IF NOT EXISTS calibrators (
    id             SERIAL PRIMARY KEY,
    slug           VARCHAR(64) NOT NULL UNIQUE,
    full_name      VARCHAR(120) NOT NULL,
    short_name     VARCHAR(64) NOT NULL,
    city           VARCHAR(80) NOT NULL,
    since_year     INTEGER NOT NULL,
    bio            TEXT NOT NULL,
    specialties    TEXT[] NOT NULL,
    tools          TEXT[] NOT NULL,
    response_hours INTEGER NOT NULL DEFAULT 2,
    is_verified    BOOLEAN NOT NULL DEFAULT TRUE,
    accent         VARCHAR(16) NOT NULL DEFAULT 'blue',
    contact        VARCHAR(80),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Готовые модифицированные прошивки (тюн-файлы)
CREATE TABLE IF NOT EXISTS tunes (
    id                 SERIAL PRIMARY KEY,
    stock_id           INTEGER NOT NULL REFERENCES stocks(id) ON DELETE CASCADE,
    title              VARCHAR(200) NOT NULL,
    tags               TEXT[] NOT NULL,
    is_cs_calculated   BOOLEAN NOT NULL DEFAULT TRUE,
    power_after_hp     INTEGER,
    torque_after_nm    INTEGER,
    price_rub          INTEGER NOT NULL CHECK (price_rub >= 0),
    file_name          VARCHAR(255) NOT NULL,
    file_path          VARCHAR(512) NOT NULL,
    tune_sha256        CHAR(64) NOT NULL UNIQUE,
    file_size_bytes    BIGINT NOT NULL CHECK (file_size_bytes > 0),
    display_size_bytes BIGINT NOT NULL CHECK (display_size_bytes > 0),
    author_name        VARCHAR(64) NOT NULL, -- Детерминированно из SHA-256 mod 8
    calibrator_id      INTEGER REFERENCES calibrators(id) ON DELETE SET NULL,
    description        TEXT,
    is_active          BOOLEAN NOT NULL DEFAULT TRUE,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tunes_stock_id       ON tunes (stock_id);
CREATE INDEX IF NOT EXISTS idx_tunes_tags_gin       ON tunes USING gin (tags);
CREATE INDEX IF NOT EXISTS idx_tunes_active_price   ON tunes (is_active, price_rub);
CREATE INDEX IF NOT EXISTS idx_tunes_calibrator_id  ON tunes (calibrator_id);

-- 7. Заказы (Robokassa InvId + фиксация цены на момент покупки)
CREATE TABLE IF NOT EXISTS orders (
    id                  SERIAL PRIMARY KEY,
    inv_id              INTEGER NOT NULL UNIQUE,
    user_id             INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tune_id             INTEGER NOT NULL REFERENCES tunes(id) ON DELETE RESTRICT,
    amount_rub          INTEGER NOT NULL CHECK (amount_rub > 0),
    base_price_rub      INTEGER,
    discount_pct        INTEGER NOT NULL DEFAULT 0 CHECK (discount_pct >= 0 AND discount_pct <= 50),
    client_note         TEXT,
    status              VARCHAR(24) NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending', 'paid', 'expired', 'failed')),
    payment_provider    VARCHAR(32) NOT NULL DEFAULT 'robokassa',
    payment_url         TEXT,
    robokassa_signature VARCHAR(128),
    bot_notified_at     TIMESTAMPTZ,
    paid_at             TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders (user_id);
CREATE INDEX IF NOT EXISTS idx_orders_status  ON orders (status);

-- 8. Одноразовые токены скачивания (строго 2 попытки / 24 часа, SELECT FOR UPDATE)
CREATE TABLE IF NOT EXISTS download_tokens (
    id                 UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    token              VARCHAR(128) NOT NULL UNIQUE,
    order_id           INTEGER NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
    user_id            INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    max_downloads      INTEGER NOT NULL DEFAULT 2 CHECK (max_downloads >= 1),
    downloads_count    INTEGER NOT NULL DEFAULT 0 CHECK (downloads_count >= 0),
    expires_at         TIMESTAMPTZ NOT NULL,
    last_downloaded_at TIMESTAMPTZ,
    created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT chk_downloads_limit CHECK (downloads_count <= max_downloads)
);

CREATE INDEX IF NOT EXISTS idx_download_tokens_user_id    ON download_tokens (user_id);
CREATE INDEX IF NOT EXISTS idx_download_tokens_expires_at ON download_tokens (expires_at);

-- 9. Аудит попыток скачивания
CREATE TABLE IF NOT EXISTS download_logs (
    id             SERIAL PRIMARY KEY,
    token_id       UUID NOT NULL REFERENCES download_tokens(id) ON DELETE CASCADE,
    attempt_number INTEGER NOT NULL,
    status_code    INTEGER NOT NULL,
    ip_address     VARCHAR(64),
    delivery_mode  VARCHAR(32) NOT NULL CHECK (delivery_mode IN ('stream', 'x-accel-redirect')),
    created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_download_logs_token_id ON download_logs (token_id);

-- 10. Заявки на отсутствующий в базе софт (без приема оплаты, аналитика спроса)
CREATE TABLE IF NOT EXISTS custom_requests (
    id                    SERIAL PRIMARY KEY,
    user_id               INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    sw_query              VARCHAR(128),
    hw_query              VARCHAR(128),
    vehicle_info          VARCHAR(255),
    requested_options     TEXT[] NOT NULL,
    comment               TEXT,
    file_name             VARCHAR(255),
    file_path             VARCHAR(512),
    file_size_bytes       BIGINT,
    file_sha256           CHAR(64),
    detected_ids          TEXT[],
    contact_info          VARCHAR(128),
    status                VARCHAR(24) NOT NULL DEFAULT 'new'
                          CHECK (status IN ('new', 'reviewed', 'added_to_base', 'archived')),
    forwarded_to_telegram BOOLEAN NOT NULL DEFAULT FALSE,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_custom_requests_user_id ON custom_requests (user_id);
CREATE INDEX IF NOT EXISTS idx_custom_requests_status  ON custom_requests (status);

-- 11. Журнал уведомлений Telegram-бота (чеки в ЛС и тихие пересылки в админ-чат)
CREATE TABLE IF NOT EXISTS bot_messages (
    id              SERIAL PRIMARY KEY,
    recipient_type  VARCHAR(16) NOT NULL CHECK (recipient_type IN ('user_dm', 'admin_chat')),
    user_id         INTEGER REFERENCES users(id) ON DELETE SET NULL,
    order_id        INTEGER REFERENCES orders(id) ON DELETE SET NULL,
    request_id      INTEGER REFERENCES custom_requests(id) ON DELETE SET NULL,
    title           VARCHAR(200) NOT NULL,
    body            TEXT NOT NULL,
    action_url      TEXT,
    action_label    VARCHAR(120),
    delivery_status VARCHAR(24) NOT NULL DEFAULT 'simulated',
    created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_bot_messages_user_id ON bot_messages (user_id);

-- 12. Комментарии и отзывы к тюнам / профилям калибровщиков
CREATE TABLE IF NOT EXISTS comments (
    id                     SERIAL PRIMARY KEY,
    tune_id                INTEGER REFERENCES tunes(id) ON DELETE CASCADE,
    calibrator_id          INTEGER REFERENCES calibrators(id) ON DELETE CASCADE,
    user_id                INTEGER REFERENCES users(id) ON DELETE SET NULL,
    author_name            VARCHAR(80) NOT NULL,
    author_contact         VARCHAR(80),
    rating                 INTEGER NOT NULL DEFAULT 5 CHECK (rating >= 1 AND rating <= 5),
    body                   TEXT NOT NULL,
    is_verified_purchase   BOOLEAN NOT NULL DEFAULT FALSE,
    helpful_count          INTEGER NOT NULL DEFAULT 0 CHECK (helpful_count >= 0),
    status                 VARCHAR(16) NOT NULL DEFAULT 'published'
                           CHECK (status IN ('published', 'hidden', 'pending')),
    created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_comments_tune_id       ON comments (tune_id);
CREATE INDEX IF NOT EXISTS idx_comments_calibrator_id ON comments (calibrator_id);
CREATE INDEX IF NOT EXISTS idx_comments_created_at    ON comments (created_at);
