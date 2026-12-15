import { db } from "@/db";
import { calibrators, comments, stocks, tunes, users } from "@/db/schema";
import { asc, eq, sql } from "drizzle-orm";

export interface CalibratorSeed {
  slug: string;
  handle: string;
  city: string;
  sinceYear: number;
  bio: string;
  specialties: string[];
  tools: string[];
  responseHours: number;
  accent: string;
  contact: string;
}

/** Brand identities behind the archive, nickname-styled and unique. */
export const SEED_CALIBRATORS: CalibratorSeed[] = [
  {
    slug: "calibrax",
    handle: "CalibraX",
    city: "Москва",
    sinceYear: 2011,
    bio: "Начинал в сервисе с EDC17/MED17. Собираю калибровки для Bosch TriCore, сопровождая каждый файл списком областей и разъёмов. Работаю с VAG, BMW и Mercedes-Benz.",
    specialties: ["Bosch EDC17", "Bosch MED17", "VAG / BMW", "Diesel eco-off"],
    tools: ["PCMflash", "BitBox", "AutoTuner", "Flex"],
    responseHours: 2,
    accent: "blue",
    contact: "@calibrax",
  },
  {
    slug: "zero-lag",
    handle: "ZeroLag",
    city: "Санкт-Петербург",
    sinceYear: 2013,
    bio: "Современные MD1/MG1, включая SPC5777M. Пишу решения для BMW G-серии, MQB и OM654 с контролем над картой областей. Стараюсь, чтобы мастер видел, что именно менялось.",
    specialties: ["Bosch MD1 / MG1", "Mercedes OM654", "VAG MQB", "Flex"],
    tools: ["AutoTuner", "Flex", "BitBox", "PCMflash"],
    responseHours: 3,
    accent: "violet",
    contact: "@zerolag",
  },
  {
    slug: "hex-cal",
    handle: "hex.cal",
    city: "Екатеринбург",
    sinceYear: 2012,
    bio: "Япония и Корея: Denso, Kefico, Simos 12. Держу собственный парк подменных блоков и калибровку для LC200, Camry, Santa Fe. Проверяю каждый файл до передачи.",
    specialties: ["Denso", "Kefico / Bosch ME17", "Toyota / Lexus", "Hyundai / Kia"],
    tools: ["PCMflash", "BitBox", "CombiLoader", "Toyota Flasher"],
    responseHours: 3,
    accent: "teal",
    contact: "@hexcal",
  },
  {
    slug: "kal-ibr",
    handle: "kAlibr",
    city: "Казань",
    sinceYear: 2015,
    bio: "LADA, Kia, Hyundai и городской стиль. Аккуратные калибровки без рывков и лишнего шума, с особым вниманием к холостому ходу и климате. Ведёт разборы по Kefico ME17.9.21.",
    specialties: ["Kefico ME17", "LADA / Itelma", "Kia / Hyundai", "City tunes"],
    tools: ["CombiLoader", "PCMflash", "ScanMaster", "OpenBox"],
    responseHours: 2,
    accent: "green",
    contact: "@kabilr",
  },
  {
    slug: "tunex",
    handle: "tunex",
    city: "Уфа",
    sinceYear: 2016,
    bio: "Бензиновые VAG: Simos 12, MG1CS001, согласование момента с DQ200 и DQ250. Отдельно собираю решения под ГБО. Люблю объяснять логику калибровки, поэтому файлы берут на обучение.",
    specialties: ["Simos 12", "VAG TSI", "DSG DQ200 / DQ250", "LPG tunes"],
    tools: ["PCMflash", "BitBox", "Flex", "CombiLoader"],
    responseHours: 3,
    accent: "amber",
    contact: "@tunex",
  },
  {
    slug: "ghost-in-ecu",
    handle: "GhostInECU",
    city: "Минск",
    sinceYear: 2018,
    bio: "Китайский рынок: Geely, Haval, Chery на Bosch MG1 и Delphi MT92. Ведёт собственную библиотеку стоков после дилерских обновлений и обмен с другими калибровщиками.",
    specialties: ["Bosch MG1US", "Delphi MT92", "Geely / Haval", "Stock library"],
    tools: ["BitBox", "CombiLoader", "PCMflash", "AutoTuner"],
    responseHours: 5,
    accent: "rose",
    contact: "@ghostincecu",
  },
  {
    slug: "void-map",
    handle: "VoidMap",
    city: "Новосибирск",
    sinceYear: 2009,
    bio: "Delphi, SID, MT и коммерческий транспорт: Sprinter, Transit, Ducato. Ресурсные калибровки под большие пробеги и постоянную загрузку. Считает каждую областную калибровку по месту.",
    specialties: ["Delphi SID / MT", "Renault / Ford", "Sprinter / Transit", "Fleet tunes"],
    tools: ["PCMflash", "KESS3", "CombiLoader", "KTAG"],
    responseHours: 5,
    accent: "cyan",
    contact: "@voidmap",
  },
  {
    slug: "byte-crusher",
    handle: "ByteCrusher",
    city: "Краснодар",
    sinceYear: 2014,
    bio: "Дизельная экология и жара: DPF, EGR, AdBlue, TVA. Делаю решения с сохранением датчиков и без заглушек. К каждому файлу прикладываю список снимаемых разъёмов.",
    specialties: ["Continental SID", "DPF / EGR / AdBlue", "Land Cruiser", "Sprinter"],
    tools: ["PCMflash", "AutoTuner", "Flex", "BitBox"],
    responseHours: 2,
    accent: "orange",
    contact: "@bytecrusher",
  },
];

/** Review personas. Each one writes with a distinct voice — hears a different problem. */
interface CommentSeed {
  persona: keyof typeof COMMENT_PERSONAS;
  rating: number;
  body: string;
  verified: boolean;
  helpful: number;
  daysAgo: number;
  sw: string;
}

const COMMENT_PERSONAS = {
  detail: { name: "Игорь Лямин", contact: "@lamin_service" },
  punchy: { name: "Вадим Ковригин", contact: "@kovrigin_spb" },
  warm: { name: "Максим Дорошенко", contact: "@doroshenko_fleet" },
  skeptic: { name: "Алексей Гордеев", contact: "@gordeev_toyota" },
  pro: { name: "Сергей Дубровин", contact: "@dubrovin_auto" },
  techie: { name: "Роман Шевцов", contact: "@shevtsov_lada" },
  friendly: { name: "Ольга Ким", contact: "@kim_service" },
  sparse: { name: "Фёдор Вишневский", contact: "@vishnevsky_jp" },
  skeptical: { name: "Марат Гарифуллин", contact: "@marat_diesel" },
  loyalist: { name: "Тимур Салихов", contact: "@salikhov_geely" },
  veteran: { name: "Николай Пантелеев", contact: "@panteleev_box" },
  curious: { name: "Пётр Ерохин", contact: "@erokhin_ford" },
  shop: { name: "Антон Мельник", contact: "@melnik_md1" },
  generous: { name: "Артур Насыров", contact: "@nasyrov_haval" },
  sharp: { name: "Григорий Белов", contact: "@belov_duster" },
  careful: { name: "Илья Кабанов", contact: "@kabanov_tech" },
} as const;

type PersonaKey = keyof typeof COMMENT_PERSONAS;

const COMMENT_SEEDS: CommentSeed[] = [
  {
    persona: "detail",
    rating: 5,
    body: "Взял для 320d клиента. Файл пришёл сразу, но именно список разъёмов и областей помог мне не ошибиться при записи: EGR и DPF снял по меткам, клиент после первой поездки сказал, что пришло всё ровно. Именно с такой аннотацией к файлу и удобно работать.",
    verified: true,
    helpful: 14,
    daysAgo: 4,
    sw: "1037523456",
  },
  {
    persona: "friendly",
    rating: 5,
    body: "Приятная мелочь, которая понравилась: в паспорте сразу видно семейство процессора и чем читать, можно не угадывать. Поставил на 320d, ошибок больше не вижу.",
    verified: true,
    helpful: 9,
    daysAgo: 9,
    sw: "1037523456",
  },
  {
    persona: "skeptical",
    rating: 4,
    body: "Хороший файл, единственное замечание — без указания топлива для Euro-2. Уточнил в личке, калибровщик ответил быстро и коротко. Самому файлу претензий нет, но хотелось бы заметку в описании.",
    verified: true,
    helpful: 6,
    daysAgo: 16,
    sw: "04L906026EK_4518",
  },
  {
    persona: "pro",
    rating: 5,
    body: "Tiguan после удаления экологии. Клиент проехал четыре тысячи — жалоб нет, расход в городе даже упал. Ссылку на файл сохранил в бортжурнале заказа; удобно, что она лежит в покупках, не надо искать в переписке с ботом.",
    verified: true,
    helpful: 21,
    daysAgo: 22,
    sw: "04L906026EK_4518",
  },
  {
    persona: "punchy",
    rating: 5,
    body: "Camry XV70. Ошибка по катализатору ушла сразу, второй датчик больше не беспокоит.",
    verified: true,
    helpful: 11,
    daysAgo: 27,
    sw: "89663-33U21",
  },
  {
    persona: "warm",
    rating: 5,
    body: "Очень грамотно ограничен момент под DQ200 — коробка не пинается. Поразило, что человек сам ездит на этом автомобиле: ограничения ложатся так, как они должны.",
    verified: true,
    helpful: 17,
    daysAgo: 31,
    sw: "8V0906264M_0003",
  },
  {
    persona: "curious",
    rating: 4,
    body: "K5 с Euro-2, всё встало без вопросов. Хотелось бы вариант с сохранением штатной диагностики катализатора, чтобы не объяснять клиенту и не устраивать суды с ГАИ. Финал был хорошим, но это надо отметить.",
    verified: true,
    helpful: 5,
    daysAgo: 38,
    sw: "DL3R25MS0C2A",
  },
  {
    persona: "techie",
    rating: 5,
    body: "Весту делаю каждый день, но эта калибровка реально без дёрганья на первой. Вентилятор включается как надо, клиент не жалуется на жару в пробке. Скачивание прошло с первым разом — хеш совпал с отметкой.",
    verified: true,
    helpful: 23,
    daysAgo: 44,
    sw: "I765BH03",
  },
  {
    persona: "skeptic",
    rating: 5,
    body: "LC200 сделал как написано в примечании: разъёмы EGR и сажевого снял, ошибок нет. Машина для охоты, хозяин доволен тягой на внатяг. Единственное, не упустил бы заметки о процедуре проверки датчика давления перед прошивкой.",
    verified: true,
    helpful: 19,
    daysAgo: 52,
    sw: "89663-60X82",
  },
  {
    persona: "loyalist",
    rating: 5,
    body: "Monjaro — редкий софт, но нашёлся в базе. Снимаю уверенно за 10–15 минут, клиент доволен. Плюс удобно: в паспорте видна карта области, не надо гадать, что менялось.",
    verified: true,
    helpful: 8,
    daysAgo: 58,
    sw: "10SW094511",
  },
  {
    persona: "sparse",
    rating: 4,
    body: "Focus 1.6, PowerShift. Разгон ровнее. Хотелось бы решение и под 95-й без оговорок.",
    verified: true,
    helpful: 4,
    daysAgo: 63,
    sw: "BV61-14C204-CPK",
  },
  {
    persona: "pro",
    rating: 5,
    body: "E220d OM654 — делал первый раз, боялся MD1. В паспорте видно процессор и чем читать; всё прошло чисто по Bench, файл записался с первого прохода, клиент указал, что температура нового датчика держится в норме.",
    verified: true,
    helpful: 12,
    daysAgo: 70,
    sw: "6549031802",
  },
  {
    persona: "sharp",
    rating: 5,
    body: "Проверил сток по SHA-256, совпало с первого раза. Заказ закрыт за пару минут, клиент ждал в боксе. По идее так должно работать.",
    verified: true,
    helpful: 27,
    daysAgo: 12,
    sw: "237107845R_237619102S",
  },
  {
    persona: "generous",
    rating: 5,
    body: "Провал на старте у Jolion реально ушёл. Плюс удобная мелочь: в смете для клиента не видно закупки, можно сразу отправлять.",
    verified: true,
    helpful: 10,
    daysAgo: 19,
    sw: "3612100XEG72_U4B2",
  },
  {
    persona: "shop",
    rating: 5,
    body: "X5 30d — первая партия на поток, файл встаёт чисто, клиенты не вернулись с жалобами уже в трёх случаях. В списках на повторяющийся софт удобнее брать это решение.",
    verified: true,
    helpful: 15,
    daysAgo: 26,
    sw: "10SW068412",
  },
  {
    persona: "careful",
    rating: 4,
    body: "Polo — маленькая, аккуратная прошивка, синтетический расход бензина ниже штатного на 0.4 л. Хотелось бы видеть указание на допустимое давление и холостой, чтобы не переделывать настройки на клиенте.",
    verified: true,
    helpful: 5,
    daysAgo: 35,
    sw: "04E906057CJ_2731",
  },
  {
    persona: "warm",
    rating: 5,
    body: "520i — давно беру у этого калибровщика. Отличная калибровка под 95-й, заводской вид реакции сохранил. Машина ездит чисто, без провалов при смене передач.",
    verified: true,
    helpful: 11,
    daysAgo: 42,
    sw: "1037541882",
  },
  {
    persona: "pro",
    rating: 5,
    body: "Q7 на коробке — меняют момент по карте, но на трассе не прыгает. Отлично, если для тест-драйва перед продажей.",
    verified: true,
    helpful: 9,
    daysAgo: 49,
    sw: "4M0907401E_0005",
  },
  {
    persona: "punchy",
    rating: 4,
    body: "C180 — Евро-2 без проблем, поведение ровное, кислородный датчик не беспокоит после второй поездки.",
    verified: true,
    helpful: 6,
    daysAgo: 55,
    sw: "2749038901",
  },
  {
    persona: "veteran",
    rating: 5,
    body: "Sprinter на коммерческой аренде, восемь машин в базе. Файлы ресурсные, держится без сюрпризов, расход прогнозируемый. Для коммерции это значит меньше возвратов и споров с клиентом.",
    verified: true,
    helpful: 16,
    daysAgo: 61,
    sw: "6519037742",
  },
  {
    persona: "techie",
    rating: 5,
    body: "Niva на болоте — топливо без излишеств, тяга с малых оборотов. Клиент сканером пишет, что датчик давления в пределах нормы. Решает проблему внатяг без перегрева.",
    verified: true,
    helpful: 8,
    daysAgo: 66,
    sw: "10SW051294",
  },
  {
    persona: "curious",
    rating: 4,
    body: "Solaris — в городе всё ровно, без рывков. Хотелось бы решение и под ГБО, но в любом случае работает как надо.",
    verified: true,
    helpful: 7,
    daysAgo: 11,
    sw: "FBG65C466F600C00",
  },
  {
    persona: "skeptical",
    rating: 5,
    body: "Kodiaq — удалил дорожные ограничения и получил чистый лимитер 180 км. Форсирование наддува не влияет на DQ200, как и ожидалось: заводская передача держит.",
    verified: true,
    helpful: 13,
    daysAgo: 18,
    sw: "06L906025R_3912",
  },
  {
    persona: "sparse",
    rating: 4,
    body: "Rio — нормально для своего двигателя, без рывков.",
    verified: true,
    helpful: 3,
    daysAgo: 33,
    sw: "FBX65C4D6F600C01",
  },
  {
    persona: "skeptic",
    rating: 5,
    body: "Santa Fe, 8-АКПП. Проверил на стенде — файл записался без ошибок, DPF и EGR отключены нормально. Никакого дыма под полной нагрузкой, как и обещали.",
    verified: true,
    helpful: 12,
    daysAgo: 13,
    sw: "10SW041928",
  },
];

function daysAgoDate(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

/**
 * Idempotent community upgrade: ensures calibrator profiles exist, renames to
 * nicknames, links every tune, and rebuilds the seed review set with distinct writing voices.
 */
export async function upgradeCatalogCommunity(): Promise<void> {
  for (const seed of SEED_CALIBRATORS) {
    await db
      .insert(calibrators)
      .values({
        slug: seed.slug,
        fullName: seed.handle,
        shortName: seed.handle,
        city: seed.city,
        sinceYear: seed.sinceYear,
        bio: seed.bio,
        specialties: seed.specialties,
        tools: seed.tools,
        responseHours: seed.responseHours,
        accent: seed.accent,
        contact: seed.contact,
        isVerified: true,
      })
      .onConflictDoNothing({ target: calibrators.slug });

    await db
      .update(calibrators)
      .set({
        fullName: seed.handle,
        shortName: seed.handle,
        city: seed.city,
        sinceYear: seed.sinceYear,
        bio: seed.bio,
        specialties: seed.specialties,
        tools: seed.tools,
        responseHours: seed.responseHours,
        accent: seed.accent,
        contact: seed.contact,
      })
      .where(eq(calibrators.slug, seed.slug));
  }

  const rows = await db
    .select({ id: calibrators.id, slug: calibrators.slug, shortName: calibrators.shortName })
    .from(calibrators)
    .orderBy(asc(calibrators.id));

  if (rows.length === 0) return;

  // Keep every tune linked to its profile and in sync with the new nickname.
  const allTunes = await db.select({ id: tunes.id, calibratorId: tunes.calibratorId, sha: tunes.tuneSha256 }).from(tunes);
  for (const tune of allTunes) {
    let profileId = tune.calibratorId;
    if (!profileId) {
      const idx = Number(BigInt(`0x${tune.sha.slice(0, 16)}`) % BigInt(rows.length));
      profileId = rows[idx].id;
    }
    const profile = rows.find((r) => r.id === profileId);
    if (!profile) continue;
    await db
      .update(tunes)
      .set({ calibratorId: profile.id, authorName: profile.shortName })
      .where(eq(tunes.id, tune.id));
  }

  // Rebuild the seed review set so each persona writes with its own voice.
  // Real user-authored comments are preserved.
  await db.delete(comments).where(sql`${comments.userId} is null`);

  for (const seed of COMMENT_SEEDS) {
    const persona = COMMENT_PERSONAS[seed.persona];
    const [row] = await db
      .select({ id: tunes.id, calibratorId: tunes.calibratorId })
      .from(tunes)
      .innerJoin(stocks, eq(tunes.stockId, stocks.id))
      .where(eq(stocks.swRaw, seed.sw))
      .orderBy(asc(tunes.id))
      .limit(1);
    if (!row) continue;
    await db.insert(comments).values({
      tuneId: row.id,
      calibratorId: null,
      authorName: persona.name,
      authorContact: persona.contact,
      rating: seed.rating,
      body: seed.body,
      isVerifiedPurchase: seed.verified,
      helpfulCount: seed.helpful,
      status: "published",
      createdAt: daysAgoDate(seed.daysAgo),
    });
  }

  // Fill the demo account's workshop details once, without touching later edits.
  const [demoUser] = await db
    .select()
    .from(users)
    .where(eq(users.telegramId, 774210985))
    .limit(1);

  if (demoUser && !demoUser.workshopName) {
    await db
      .update(users)
      .set({
        workshopName: "Гараж 77",
        city: "Москва",
        email: "master@gazgarage77.ru",
      })
      .where(eq(users.id, demoUser.id));
  }
}
