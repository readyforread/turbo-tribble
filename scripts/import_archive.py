#!/usr/bin/env python3
"""
FlashVault — CLI-скрипт массового импорта архива чип-тюнинг прошивок (~15 000 папок / ~80 ГБ).

Структура директорий:
  <root_dir>/<Марка>/<Модель>/[Поколение_Двигатель]/<ЭБУ>/<файлы .bin/.ori/.mod>

Пример запуска (тестовый прогон без записи в БД):
  python3 scripts/import_archive.py \
      --root-dir /var/data/firmwares_storage \
      --prices-csv scripts/prices_sample.csv \
      --dry-run

Боевой запуск:
  python3 scripts/import_archive.py \
      --root-dir /var/data/firmwares_storage \
      --prices-csv scripts/prices_sample.csv \
      --dsn postgresql://postgres:postgres@127.0.0.1:5432/app_db
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import os
import re
import sys
from dataclasses import dataclass
from pathlib import Path
from typing import Iterable, Optional

CHUNK_SIZE = 64 * 1024  # 64 КБ потоковое чтение без нагрузки на RAM
BINARY_EXTENSIONS = {".bin", ".ori", ".mod", ".mpc", ".fls", ".epr", ".hex", ".bcf"}

# Детерминированный список из 8 калибровщиков (выбор строго по SHA-256 % 8)
CALIBRATOR_AUTHORS: tuple[str, ...] = (
    "А.В.",
    "Д.К. Tuning",
    "AutoLab_Msk",
    "S.M. Chip",
    "V.N. Calibration",
    "ProTune_77",
    "Е.П.",
    "K.R. Motorsport",
)

STOCK_MARKERS = re.compile(r"(?:^|[_\-\s.])(ori|orig|original|stock|сток|std)(?:$|[_\-\s.])", re.I)

TAG_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("Stage 2", re.compile(r"(?:^|[_\-\s.+])(st2|stage[\s_\-]?2)(?:$|[_\-\s.+])", re.I)),
    ("Stage 1", re.compile(r"(?:^|[_\-\s.+])(st1|stage[\s_\-]?1|tun|tune|mod|dyn)(?:$|[_\-\s.+])", re.I)),
    ("Euro-2", re.compile(r"(?:^|[_\-\s.+])(e2|euro[\s_\-]?2|евро2|cat[\s_\-]?off|nocat)(?:$|[_\-\s.+])", re.I)),
    ("DPF Off", re.compile(r"(?:^|[_\-\s.+])(dpf|fap|nodpf|nofap)(?:[\s_\-]?off)?(?:$|[_\-\s.+])", re.I)),
    ("EGR Off", re.compile(r"(?:^|[_\-\s.+])(egr|noegr|agr)(?:[\s_\-]?off)?(?:$|[_\-\s.+])", re.I)),
    ("AdBlue Off", re.compile(r"(?:^|[_\-\s.+])(adblue|scr|noscr|nox)(?:[\s_\-]?off)?(?:$|[_\-\s.+])", re.I)),
    ("TVA Off", re.compile(r"(?:^|[_\-\s.+])(tva|notva)(?:[\s_\-]?off)?(?:$|[_\-\s.+])", re.I)),
    ("Flaps Off", re.compile(r"(?:^|[_\-\s.+])(flaps|swirl|vsaf|noflaps)(?:[\s_\-]?off)?(?:$|[_\-\s.+])", re.I)),
    ("Vmax Off", re.compile(r"(?:^|[_\-\s.+])(vmax|novmax|speedlimit)(?:[\s_\-]?off)?(?:$|[_\-\s.+])", re.I)),
    ("Immo Off", re.compile(r"(?:^|[_\-\s.+])(immo[\s_\-]?off|noimmo)(?:$|[_\-\s.+])", re.I)),
    ("Pop&Bang", re.compile(r"(?:^|[_\-\s.+])(pop|pops|popbang|crackle)(?:$|[_\-\s.+])", re.I)),
    ("Start/Stop Off", re.compile(r"(?:^|[_\-\s.+])(startstop|ssa[\s_\-]?off)(?:$|[_\-\s.+])", re.I)),
]

NOCS_RE = re.compile(r"(?:^|[_\-\s.])(nocs|no[\s_\-]?cs|cs[\s_\-]?off)(?:$|[_\-\s.])", re.I)

SW_REGEXES = [
    re.compile(rb"\b1037[0-9]{6}\b"),
    re.compile(rb"\b10SW[0-9]{6}\b", re.I),
    re.compile(rb"\b(?:0[3468][A-Z]|4M0|8V0)90[67][0-9]{3}[A-Z]{0,2}(?:_[0-9]{4})?\b"),
    re.compile(rb"\b(?:654|651|642|274|276)903[0-9]{4}\b"),
    re.compile(rb"\b89663-[0-9A-Z]{5}\b", re.I),
    re.compile(rb"\bFB[GX][0-9A-Z]{10,14}\b", re.I),
    re.compile(rb"\bDL3R[0-9A-Z]{6,10}\b", re.I),
    re.compile(rb"\bI[478][0-9A-Z]{6}\b"),
    re.compile(rb"\b[A-Z]{2}6[0-9]-14C[0-9]{3}-[A-Z]{2,3}\b"),
    re.compile(rb"\b23710[0-9]{4}[A-Z](?:_23761[0-9]{4}[A-Z])?\b"),
    re.compile(rb"\b3612100[A-Z0-9]{4,6}(?:_[A-Z0-9]{2,6})?\b"),
]

HW_REGEXES = [
    re.compile(rb"\b0281[\s\-_]?[0-9A-Z]{3}[\s\-_]?[0-9A-Z]{3}\b"),
    re.compile(rb"\b0261[\s\-_]?[0-9A-Z]{3}[\s\-_]?[0-9A-Z]{3}\b"),
    re.compile(rb"\b(?:0[3468][A-Z]|4M0|06K)907[0-9]{3}[A-Z]{0,2}\b"),
    re.compile(rb"\b(?:654|651|642|274|276)901[0-9]{4}\b"),
    re.compile(rb"\b89661-[0-9A-Z]{5}\b", re.I),
    re.compile(rb"\b391[01][0-9]-[0-9A-Z]{5}\b", re.I),
    re.compile(rb"\b84500[0-9]{5}\b"),
    re.compile(rb"\b2869[0-9]{4}\b"),
]

BRAND_CANONICAL = {
    "bmw": "BMW",
    "vw": "Volkswagen",
    "volkswagen": "Volkswagen",
    "skoda": "Skoda",
    "audi": "Audi",
    "mb": "Mercedes-Benz",
    "mercedes": "Mercedes-Benz",
    "mercedes-benz": "Mercedes-Benz",
    "toyota": "Toyota",
    "lexus": "Lexus",
    "hyundai": "Hyundai",
    "kia": "Kia",
    "lada": "LADA",
    "vaz": "LADA",
    "geely": "Geely",
    "haval": "Haval",
    "chery": "Chery",
    "ford": "Ford",
    "renault": "Renault",
    "nissan": "Nissan",
    "mazda": "Mazda",
}


@dataclass(frozen=True)
class PriceRule:
    brand_pattern: str
    ecu_pattern: str
    required_tags: frozenset[str]
    price_rub: int


def normalize_id(raw: str) -> str:
    return re.sub(r"[\s\-_./\\:,;]+", "", raw.strip().upper())


def slugify(value: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", value.strip().lower()).strip("-")


def canonical_brand(raw: str) -> str:
    key = raw.strip().lower()
    return BRAND_CANONICAL.get(key, raw.strip().title())


def pick_author_deterministic(sha256_hex: str) -> str:
    idx = int(sha256_hex, 16) % len(CALIBRATOR_AUTHORS)
    return CALIBRATOR_AUTHORS[idx]


def extract_tags(filename: str) -> list[str]:
    stem = Path(filename).stem
    return [tag for tag, pattern in TAG_PATTERNS if pattern.search(stem)]


def stream_hash_and_ids(file_path: Path, filename_hint: str) -> tuple[str, int, Optional[str], Optional[str]]:
    hasher = hashlib.sha256()
    total_size = 0
    sw_found: Optional[str] = None
    hw_found: Optional[str] = None

    hint_bytes = filename_hint.encode("latin1", errors="ignore")
    for rx in SW_REGEXES:
        m = rx.search(hint_bytes)
        if m:
            sw_found = m.group(0).decode("latin1")
            break
    for rx in HW_REGEXES:
        m = rx.search(hint_bytes)
        if m:
            hw_found = m.group(0).decode("latin1")
            break

    overlap = b""
    with file_path.open("rb") as fh:
        while chunk := fh.read(CHUNK_SIZE):
            total_size += len(chunk)
            hasher.update(chunk)
            if sw_found is None or hw_found is None:
                window = overlap + chunk
                if sw_found is None:
                    for rx in SW_REGEXES:
                        m = rx.search(window)
                        if m:
                            sw_found = m.group(0).decode("latin1")
                            break
                if hw_found is None:
                    for rx in HW_REGEXES:
                        m = rx.search(window)
                        if m:
                            hw_found = m.group(0).decode("latin1")
                            break
                overlap = chunk[-48:]

    return hasher.hexdigest(), total_size, sw_found, hw_found


def load_prices(csv_path: Path) -> list[PriceRule]:
    rules: list[PriceRule] = []
    with csv_path.open("r", encoding="utf-8-sig", newline="") as fh:
        reader = csv.DictReader(fh)
        for row in reader:
            tags_raw = (row.get("tags") or "").strip()
            req_tags = frozenset(t.strip() for t in tags_raw.split("|") if t.strip())
            rules.append(
                PriceRule(
                    brand_pattern=(row.get("brand") or "*").strip().lower(),
                    ecu_pattern=(row.get("ecu_pattern") or "*").strip().lower(),
                    required_tags=req_tags,
                    price_rub=int(row["price_rub"]),
                )
            )
    # Наиболее специфичные правила (больше тегов + точная марка/ЭБУ) проверяются первыми
    rules.sort(
        key=lambda r: (
            len(r.required_tags),
            0 if r.ecu_pattern == "*" else len(r.ecu_pattern),
            0 if r.brand_pattern == "*" else 1,
        ),
        reverse=True,
    )
    return rules


def resolve_price(rules: list[PriceRule], brand: str, ecu: str, tags: Iterable[str]) -> Optional[int]:
    b_low = brand.lower()
    e_low = ecu.lower()
    t_set = set(tags)
    for rule in rules:
        if rule.brand_pattern != "*" and rule.brand_pattern != b_low:
            continue
        if rule.ecu_pattern != "*" and rule.ecu_pattern not in e_low:
            continue
        if not rule.required_tags.issubset(t_set):
            continue
        return rule.price_rub
    return None


def classify_folder_files(files: list[Path]) -> tuple[Optional[Path], list[Path], Optional[str]]:
    stock_candidates: list[Path] = []
    tunes: list[Path] = []

    for f in files:
        tags = extract_tags(f.name)
        is_explicit_stock = bool(STOCK_MARKERS.search(f.stem)) or f.suffix.lower() == ".ori"
        if is_explicit_stock and not tags:
            stock_candidates.append(f)
        elif tags:
            tunes.append(f)
        else:
            stock_candidates.append(f)

    if len(stock_candidates) == 0:
        return None, [], "Не найден стоковый файл (ori/orig/stock)"
    if len(stock_candidates) > 1:
        return None, [], f"Несколько кандидатов на сток: {', '.join(c.name for c in stock_candidates)}"
    if not tunes:
        return None, [], "В папке отсутствует модифицированный тюн-файл"
    return stock_candidates[0], tunes, None


def main() -> int:
    parser = argparse.ArgumentParser(description="Импорт архива чип-тюнинг прошивок FlashVault")
    parser.add_argument("--root-dir", required=True, type=Path, help="Корневая папка архива (~80 ГБ)")
    parser.add_argument("--prices-csv", required=True, type=Path, help="CSV файл прайс-листа")
    parser.add_argument("--dsn", default=os.getenv("DATABASE_URL", ""), help="PostgreSQL connection DSN")
    parser.add_argument("--errors-csv", default="import_errors.csv", type=Path, help="Путь к логу ошибок")
    parser.add_argument("--dry-run", action="store_true", help="Тестовый прогон без записи в БД")
    args = parser.parse_args()

    if not args.root_dir.is_dir():
        print(f"Ошибка: директория не найдена: {args.root_dir}", file=sys.stderr)
        return 1

    rules = load_prices(args.prices_csv)
    conn = None
    if not args.dry_run:
        try:
            import psycopg  # type: ignore
        except ImportError:
            print("Установите psycopg[binary]: pip install 'psycopg[binary]'", file=sys.stderr)
            return 1
        conn = psycopg.connect(args.dsn, autocommit=False)

    errors: list[tuple[str, str]] = []
    scanned_folders = 0
    imported_stocks = 0
    imported_tunes = 0

    for dirpath, _dirnames, filenames in os.walk(args.root_dir):
        current = Path(dirpath)
        bin_files = [
            current / fn for fn in sorted(filenames) if Path(fn).suffix.lower() in BINARY_EXTENSIONS
        ]
        if not bin_files:
            continue

        scanned_folders += 1
        rel_parts = current.relative_to(args.root_dir).parts
        if len(rel_parts) < 3:
            errors.append((str(current), "Слишком короткий путь (ожидалось Марка/Модель/[Двигатель]/ЭБУ)"))
            continue

        brand = canonical_brand(rel_parts[0])
        model = rel_parts[1].replace("_", " ").strip()
        if len(rel_parts) >= 5:
            generation = rel_parts[2].replace("_", " ").strip()
            ecu_name = rel_parts[3].replace("_", " ").strip()
        elif len(rel_parts) == 4:
            part3_bytes = rel_parts[3].encode("latin1", errors="ignore")
            is_sw_leaf = any(rx.search(part3_bytes) for rx in SW_REGEXES)
            if is_sw_leaf:
                generation = "Base"
                ecu_name = rel_parts[2].replace("_", " ").strip()
            else:
                generation = rel_parts[2].replace("_", " ").strip()
                ecu_name = rel_parts[3].replace("_", " ").strip()
        else:
            generation = "Base"
            ecu_name = rel_parts[2].replace("_", " ").strip()

        stock_file, tune_files, err_reason = classify_folder_files(bin_files)
        if err_reason or stock_file is None:
            errors.append((str(current), err_reason or "Ошибка классификации файлов"))
            continue

        stock_sha, stock_size, sw_raw, hw_raw = stream_hash_and_ids(
            stock_file, f"{current.name}_{stock_file.name}"
        )
        if not sw_raw:
            errors.append((str(stock_file), "Не удалось извлечь SW идентификатор из имени или дампа"))
            continue
        hw_raw = hw_raw or "UNKNOWN"

        prepared_tunes = []
        for tf in tune_files:
            tags = extract_tags(tf.name)
            if not tags:
                errors.append((str(tf), "Не распознаны теги модификации"))
                continue
            price = resolve_price(rules, brand, ecu_name, tags)
            if price is None:
                errors.append((str(tf), f"Цена не найдена в CSV ({brand} / {ecu_name} / {'+'.join(tags)})"))
                continue
            t_sha, t_size, _, _ = stream_hash_and_ids(tf, tf.name)
            is_cs = not bool(NOCS_RE.search(tf.stem))
            author = pick_author_deterministic(t_sha)
            prepared_tunes.append((tf, tags, price, t_sha, t_size, is_cs, author))

        if not prepared_tunes:
            continue

        imported_stocks += 1
        imported_tunes += len(prepared_tunes)

        if conn is not None:
            with conn.cursor() as cur:
                cur.execute(
                    "INSERT INTO brands (name, slug) VALUES (%s, %s) ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name RETURNING id",
                    (brand, slugify(brand)),
                )
                brand_id = cur.fetchone()[0]

                cur.execute(
                    "INSERT INTO models (brand_id, name, generation) VALUES (%s, %s, %s) ON CONFLICT (brand_id, name, generation) DO UPDATE SET name = EXCLUDED.name RETURNING id",
                    (brand_id, model, generation),
                )
                model_id = cur.fetchone()[0]

                vendor = ecu_name.split()[0]
                cur.execute(
                    "INSERT INTO ecus (vendor, name) VALUES (%s, %s) ON CONFLICT (name) DO UPDATE SET vendor = EXCLUDED.vendor RETURNING id",
                    (vendor, ecu_name),
                )
                ecu_id = cur.fetchone()[0]

                stock_rel = stock_file.relative_to(args.root_dir).as_posix()
                cur.execute(
                    """
                    INSERT INTO stocks (model_id, ecu_id, sw_raw, sw_norm, hw_raw, hw_norm, stock_sha256, file_size_bytes, display_size_bytes, file_name, file_path)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                    ON CONFLICT (stock_sha256) DO UPDATE SET file_path = EXCLUDED.file_path
                    RETURNING id
                    """,
                    (
                        model_id,
                        ecu_id,
                        sw_raw,
                        normalize_id(sw_raw),
                        hw_raw,
                        normalize_id(hw_raw),
                        stock_sha,
                        stock_size,
                        stock_size,
                        stock_file.name,
                        stock_rel,
                    ),
                )
                stock_id = cur.fetchone()[0]

                for tf, tags, price, t_sha, t_size, is_cs, author in prepared_tunes:
                    tune_rel = tf.relative_to(args.root_dir).as_posix()
                    title = " + ".join(tags)
                    cur.execute(
                        """
                        INSERT INTO tunes (stock_id, title, tags, is_cs_calculated, price_rub, file_name, file_path, tune_sha256, file_size_bytes, display_size_bytes, author_name)
                        VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                        ON CONFLICT (tune_sha256) DO UPDATE SET price_rub = EXCLUDED.price_rub, tags = EXCLUDED.tags
                        """,
                        (stock_id, title, tags, is_cs, price, tf.name, tune_rel, t_sha, t_size, t_size, author),
                    )
            if imported_stocks % 200 == 0:
                conn.commit()
                print(f"Обработано стоков: {imported_stocks}, тюнов: {imported_tunes}...")

    if conn is not None:
        conn.commit()
        conn.close()

    with args.errors_csv.open("w", encoding="utf-8-sig", newline="") as fh:
        writer = csv.writer(fh)
        writer.writerow(["path", "reason"])
        writer.writerows(errors)

    mode = "DRY-RUN (без записи в БД)" if args.dry_run else "PRODUCTION COMMIT"
    print(f"[{mode}] Папок: {scanned_folders} | Стоков: {imported_stocks} | Тюнов: {imported_tunes} | Ошибок: {len(errors)}")
    print(f"Отчет об ошибках сохранен в: {args.errors_csv}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
