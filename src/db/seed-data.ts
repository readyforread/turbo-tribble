import crypto from "crypto";
import { db, pool } from "@/db";
import {
  botMessages,
  brands,
  customRequests,
  downloadTokens,
  ecus,
  models,
  orders,
  stocks,
  tunes,
  users,
} from "@/db/schema";
import { eq, sql } from "drizzle-orm";
import {
  normalizeIdentifier,
  pickAuthorDeterministic,
} from "@/lib/format";
import {
  buildDeterministicFirmwareBuffer,
  ensureFirmwareFileOnDisk,
} from "@/lib/firmware-server";
import { upgradeCatalogCommunity } from "@/db/seed-community";

interface SeedTuneSpec {
  suffix: string;
  title: string;
  tags: string[];
  isCsCalculated: boolean;
  powerAfterHp?: number;
  torqueAfterNm?: number;
  priceRub: number;
  description: string;
}

interface SeedVehicleSpec {
  brand: string;
  brandSlug: string;
  country: string;
  model: string;
  generation: string;
  engineCode: string;
  fuelType: "diesel" | "petrol";
  powerStockHp: number;
  torqueStockNm: number;
  ecuVendor: string;
  ecuName: string;
  ecuFamily: string;
  readMethods: string;
  swRaw: string;
  hwRaw: string;
  calId?: string;
  displaySizeBytes: number;
  notes?: string;
  tunes: SeedTuneSpec[];
}

export const SEED_CATALOG: SeedVehicleSpec[] = [
  {
    brand: "BMW",
    brandSlug: "bmw",
    country: "Germany",
    model: "320d",
    generation: "F30 • 2.0d B47 (190 л.с.)",
    engineCode: "B47D20",
    fuelType: "diesel",
    powerStockHp: 190,
    torqueStockNm: 400,
    ecuVendor: "Bosch",
    ecuName: "Bosch EDC17C50",
    ecuFamily: "TriCore TC1797",
    readMethods: "PCMflash 71, BitBox, AutoTuner, KTAG",
    swRaw: "1037523456",
    hwRaw: "0281-031-482",
    calId: "O_7HHL0-0000286B-005",
    displaySizeBytes: 4 * 1024 * 1024,
    notes: "Подходит для чтения в Bench (модуль 71) и OBD VR при совпадении SW.",
    tunes: [
      {
        suffix: "Stage1_CSOK",
        title: "Stage 1 (Dynamic, без дыма)",
        tags: ["Stage 1", "Vmax Off"],
        isCsCalculated: true,
        powerAfterHp: 230,
        torqueAfterNm: 470,
        priceRub: 4500,
        description: "Оптимизированный наддув и топливоподача, сохранена штатная экология DPF/EGR.",
      },
      {
        suffix: "Stage1_DPF_EGR_Off_CSOK",
        title: "Stage 1 + DPF Off + EGR Off",
        tags: ["Stage 1", "DPF Off", "EGR Off", "Vmax Off"],
        isCsCalculated: true,
        powerAfterHp: 232,
        torqueAfterNm: 480,
        priceRub: 6000,
        description: "Корректное отключение сажевого фильтра и клапана EGR со снятием разъёмов.",
      },
      {
        suffix: "DPF_EGR_Off_NOCS",
        title: "DPF Off + EGR Off (без тюна)",
        tags: ["DPF Off", "EGR Off"],
        isCsCalculated: false,
        powerAfterHp: 190,
        torqueAfterNm: 400,
        priceRub: 3500,
        description: "Заводская мощность, программно отключена регенерация DPF и EGR. КС считает загрузчик.",
      },
    ],
  },
  {
    brand: "BMW",
    brandSlug: "bmw",
    country: "Germany",
    model: "X5 30d",
    generation: "G05 • 3.0d B57 (249 л.с.)",
    engineCode: "B57D30",
    fuelType: "diesel",
    powerStockHp: 249,
    torqueStockNm: 620,
    ecuVendor: "Bosch",
    ecuName: "Bosch MD1CP002",
    ecuFamily: "MD1 SPC5777M",
    readMethods: "AutoTuner, Flex, PCMflash 92 (до 06.2020)",
    swRaw: "10SW068412",
    hwRaw: "0281-035-910",
    displaySizeBytes: 8 * 1024 * 1024,
    notes: "Для блоков производства до 06/2020 без FEMTO-блокировки.",
    tunes: [
      {
        suffix: "Stage1_CSOK",
        title: "Stage 1 (Откатано на стенде)",
        tags: ["Stage 1", "Vmax Off", "Start/Stop Off"],
        isCsCalculated: true,
        powerAfterHp: 330,
        torqueAfterNm: 740,
        priceRub: 9500,
        description: "Плавный рост момента, безопасные EGT, ограничение максимальной скорости снято.",
      },
      {
        suffix: "Stage1_EGR_DPF_SCR_Off",
        title: "Stage 1 + DPF + EGR + AdBlue Off",
        tags: ["Stage 1", "DPF Off", "EGR Off", "AdBlue Off", "Vmax Off"],
        isCsCalculated: false,
        powerAfterHp: 335,
        torqueAfterNm: 750,
        priceRub: 12000,
        description: "Полный пакет экологии с отключением SCR/AdBlue и сбросом счётчика запуска.",
      },
    ],
  },
  {
    brand: "BMW",
    brandSlug: "bmw",
    country: "Germany",
    model: "520i",
    generation: "F10 • 2.0T N20 (184 л.с.)",
    engineCode: "N20B20",
    fuelType: "petrol",
    powerStockHp: 184,
    torqueStockNm: 270,
    ecuVendor: "Bosch",
    ecuName: "Bosch MEVD17.2.9",
    ecuFamily: "TriCore TC1797",
    readMethods: "BitBox, PCMflash 71, AutoTuner",
    swRaw: "1037541882",
    hwRaw: "0261S09445",
    displaySizeBytes: 4 * 1024 * 1024,
    tunes: [
      {
        suffix: "Stage1_E2_CSOK",
        title: "Stage 1 + Euro-2 (АИ-98/100)",
        tags: ["Stage 1", "Euro-2", "Vmax Off"],
        isCsCalculated: true,
        powerAfterHp: 255,
        torqueAfterNm: 380,
        priceRub: 5500,
        description: "Прошивка с калибровками 528i+, полноценный Евро-2 с отключением ДК2.",
      },
      {
        suffix: "Euro2_CSOK",
        title: "Euro-2 (сток мощность)",
        tags: ["Euro-2"],
        isCsCalculated: true,
        powerAfterHp: 184,
        torqueAfterNm: 270,
        priceRub: 3000,
        description: "Отключён контроль катализатора и задний датчик кислорода (P0420).",
      },
    ],
  },
  {
    brand: "Volkswagen",
    brandSlug: "volkswagen",
    country: "Germany",
    model: "Tiguan II",
    generation: "AD1 • 2.0 TDI DBGC (150 л.с.)",
    engineCode: "DBGC",
    fuelType: "diesel",
    powerStockHp: 150,
    torqueStockNm: 340,
    ecuVendor: "Bosch",
    ecuName: "Bosch EDC17C74",
    ecuFamily: "TriCore TC1793",
    readMethods: "PCMflash 50/71, CombiLoader, Flex",
    swRaw: "04L906026EK_4518",
    hwRaw: "04L907309P",
    displaySizeBytes: 4 * 1024 * 1024,
    tunes: [
      {
        suffix: "Stage1_CSOK",
        title: "Stage 1 (Безопасный под DQ500)",
        tags: ["Stage 1", "Vmax Off"],
        isCsCalculated: true,
        powerAfterHp: 192,
        torqueAfterNm: 420,
        priceRub: 4000,
        description: "Бодрая тяга с 1600 об/мин, бережное согласование момента с DSG DQ500.",
      },
      {
        suffix: "Stage1_DPF_EGR_Off_CSOK",
        title: "Stage 1 + DPF Off + EGR Off",
        tags: ["Stage 1", "DPF Off", "EGR Off"],
        isCsCalculated: true,
        powerAfterHp: 195,
        torqueAfterNm: 430,
        priceRub: 5500,
        description: "Проверенный коммерческий софт с закрытием EGR в 0% и отключением DPF.",
      },
      {
        suffix: "DPF_EGR_AdBlue_Off",
        title: "DPF + EGR + AdBlue Off",
        tags: ["DPF Off", "EGR Off", "AdBlue Off"],
        isCsCalculated: true,
        powerAfterHp: 150,
        torqueAfterNm: 340,
        priceRub: 5000,
        description: "Отключение всех контуров экологии без увеличения мощности.",
      },
    ],
  },
  {
    brand: "Volkswagen",
    brandSlug: "volkswagen",
    country: "Germany",
    model: "Polo Sedan",
    generation: "6R • 1.6 MPI CWVA (110 л.с.)",
    engineCode: "CWVA",
    fuelType: "petrol",
    powerStockHp: 110,
    torqueStockNm: 155,
    ecuVendor: "Bosch",
    ecuName: "Bosch ME17.5.26",
    ecuFamily: "TriCore TC1724",
    readMethods: "PCMflash 48/71, CombiLoader",
    swRaw: "04E906057CJ_2731",
    hwRaw: "04E907309AF",
    displaySizeBytes: 1.5 * 1024 * 1024,
    tunes: [
      {
        suffix: "Stage1_E2_CSOK",
        title: "Stage 1 + Euro-2 (АИ-92/95)",
        tags: ["Stage 1", "Euro-2"],
        isCsCalculated: true,
        powerAfterHp: 124,
        torqueAfterNm: 170,
        priceRub: 2000,
        description: "Убран затуп электронной педали газа, улучшена тяга с кондиционером.",
      },
      {
        suffix: "Euro2_CSOK",
        title: "Euro-2 (чистый сток)",
        tags: ["Euro-2"],
        isCsCalculated: true,
        powerAfterHp: 110,
        torqueAfterNm: 155,
        priceRub: 1200,
        description: "Корректный Евро-2 с отключением нагревателя и диагностики ДК2.",
      },
    ],
  },
  {
    brand: "Skoda",
    brandSlug: "skoda",
    country: "Czech Republic",
    model: "Octavia A7",
    generation: "5E • 1.8 TSI CJSA (180 л.с.)",
    engineCode: "CJSA",
    fuelType: "petrol",
    powerStockHp: 180,
    torqueStockNm: 250,
    ecuVendor: "Siemens/Continental",
    ecuName: "Continental Simos 12.1",
    ecuFamily: "TriCore TC1797",
    readMethods: "PCMflash 48, BitBox, Flex",
    swRaw: "8V0906264M_0003",
    hwRaw: "06K907425B",
    displaySizeBytes: 4 * 1024 * 1024,
    tunes: [
      {
        suffix: "Stage1_DQ200_CSOK",
        title: "Stage 1 (лимит 325 Н·м под DQ200)",
        tags: ["Stage 1", "Vmax Off"],
        isCsCalculated: true,
        powerAfterHp: 235,
        torqueAfterNm: 325,
        priceRub: 4800,
        description: "Сниженная термонагрузка, калибровка под бензин АИ-95/98 с защитой сцепления DSG.",
      },
      {
        suffix: "Stage2_E2_NOCS",
        title: "Stage 2 + Euro-2 (под даунпайп)",
        tags: ["Stage 2", "Euro-2", "Vmax Off", "Pop&Bang"],
        isCsCalculated: false,
        powerAfterHp: 260,
        torqueAfterNm: 380,
        priceRub: 6500,
        description: "Для МКПП / полного привода DQ250 с бескатализаторным выпуском, мягкий попкорн в Sport.",
      },
    ],
  },
  {
    brand: "Skoda",
    brandSlug: "skoda",
    country: "Czech Republic",
    model: "Kodiaq",
    generation: "NS7 • 2.0 TSI CZPA (180 л.с.)",
    engineCode: "CZPA",
    fuelType: "petrol",
    powerStockHp: 180,
    torqueStockNm: 320,
    ecuVendor: "Bosch",
    ecuName: "Bosch MG1CS001",
    ecuFamily: "MG1 SPC5777M",
    readMethods: "PCMflash 89, AutoTuner, Flex",
    swRaw: "06L906025R_3912",
    hwRaw: "06L907309B",
    displaySizeBytes: 8 * 1024 * 1024,
    tunes: [
      {
        suffix: "Stage1_95_CSOK",
        title: "Stage 1 (АИ-95/98)",
        tags: ["Stage 1", "Vmax Off"],
        isCsCalculated: true,
        powerAfterHp: 240,
        torqueAfterNm: 410,
        priceRub: 7500,
        description: "Разгон 0–100 сокращается до 6.6 сек без потери ресурса турбины.",
      },
      {
        suffix: "Stage1_E2_CSOK",
        title: "Stage 1 + Euro-2",
        tags: ["Stage 1", "Euro-2", "Start/Stop Off"],
        isCsCalculated: true,
        powerAfterHp: 245,
        torqueAfterNm: 415,
        priceRub: 8500,
        description: "Тюнинг-версия с отключённым контролем катализатора и Start/Stop.",
      },
    ],
  },
  {
    brand: "Audi",
    brandSlug: "audi",
    country: "Germany",
    model: "Q7",
    generation: "4M • 3.0 TDI CVMD (249 л.с.)",
    engineCode: "CVMD",
    fuelType: "diesel",
    powerStockHp: 249,
    torqueStockNm: 600,
    ecuVendor: "Bosch",
    ecuName: "Bosch EDC17CP54",
    ecuFamily: "TriCore TC1793",
    readMethods: "PCMflash 50/71, Flex, AutoTuner",
    swRaw: "4M0907401E_0005",
    hwRaw: "4M0907401",
    displaySizeBytes: 4 * 1024 * 1024,
    tunes: [
      {
        suffix: "Stage1_CSOK",
        title: "Stage 1 (315 л.с. / 690 Н·м)",
        tags: ["Stage 1", "Vmax Off"],
        isCsCalculated: true,
        powerAfterHp: 315,
        torqueAfterNm: 690,
        priceRub: 6500,
        description: "Уверенный обгон на трассе, корректные лимитеры крутящего момента под ZF 8HP.",
      },
      {
        suffix: "Stage1_DPF_EGR_Flaps_Off",
        title: "Stage 1 + DPF + EGR + Flaps Off",
        tags: ["Stage 1", "DPF Off", "EGR Off", "Flaps Off"],
        isCsCalculated: true,
        powerAfterHp: 320,
        torqueAfterNm: 700,
        priceRub: 8500,
        description: "Полное удаление экологии и вихревых заслонок впуска.",
      },
    ],
  },
  {
    brand: "Mercedes-Benz",
    brandSlug: "mercedes-benz",
    country: "Germany",
    model: "E220d",
    generation: "W213 • 2.0d OM654 (194 л.с.)",
    engineCode: "OM654.920",
    fuelType: "diesel",
    powerStockHp: 194,
    torqueStockNm: 400,
    ecuVendor: "Bosch",
    ecuName: "Bosch MD1CP001",
    ecuFamily: "MD1 SPC5777M",
    readMethods: "AutoTuner, Flex, BitBox Bench",
    swRaw: "6549031802",
    hwRaw: "6549014400",
    displaySizeBytes: 8 * 1024 * 1024,
    tunes: [
      {
        suffix: "Stage1_CSOK",
        title: "Stage 1 + Vmax Off",
        tags: ["Stage 1", "Vmax Off"],
        isCsCalculated: true,
        powerAfterHp: 235,
        torqueAfterNm: 490,
        priceRub: 9000,
        description: "Плавное переключение 9G-Tronic, штатный сажевый фильтр работает в ресурсе.",
      },
      {
        suffix: "AdBlue_DPF_EGR_Off",
        title: "AdBlue Off + DPF Off + EGR Off",
        tags: ["AdBlue Off", "DPF Off", "EGR Off"],
        isCsCalculated: false,
        powerAfterHp: 194,
        torqueAfterNm: 400,
        priceRub: 10500,
        description: "Отключение SCR/NOx со снятием предохранителя блока AdBlue, сброс таймера км.",
      },
    ],
  },
  {
    brand: "Mercedes-Benz",
    brandSlug: "mercedes-benz",
    country: "Germany",
    model: "C180",
    generation: "W205 • 1.6T M274 (156 л.с.)",
    engineCode: "M274.910",
    fuelType: "petrol",
    powerStockHp: 156,
    torqueStockNm: 250,
    ecuVendor: "Bosch",
    ecuName: "Bosch MED17.7.2",
    ecuFamily: "TriCore TC1797",
    readMethods: "PCMflash 69/71, BitBox, CombiLoader",
    swRaw: "2749038901",
    hwRaw: "2749011500",
    displaySizeBytes: 4 * 1024 * 1024,
    tunes: [
      {
        suffix: "Stage1_E2_CSOK",
        title: "Stage 1 + Euro-2",
        tags: ["Stage 1", "Euro-2", "Vmax Off"],
        isCsCalculated: true,
        powerAfterHp: 185,
        torqueAfterNm: 305,
        priceRub: 5500,
        description: "Живой отклик педали и стабильное давление наддува, Евро-2 включён.",
      },
      {
        suffix: "Euro2_CSOK",
        title: "Euro-2 (сток)",
        tags: ["Euro-2"],
        isCsCalculated: true,
        powerAfterHp: 156,
        torqueAfterNm: 250,
        priceRub: 3200,
        description: "Заводская программа без диагностики катализатора и второго лямбда-зонда.",
      },
    ],
  },
  {
    brand: "Mercedes-Benz",
    brandSlug: "mercedes-benz",
    country: "Germany",
    model: "Sprinter",
    generation: "W906 • 2.2 CDI OM651 (129 л.с.)",
    engineCode: "OM651.955",
    fuelType: "diesel",
    powerStockHp: 129,
    torqueStockNm: 305,
    ecuVendor: "Delphi",
    ecuName: "Delphi CRD3.20",
    ecuFamily: "TriCore TC1797",
    readMethods: "PCMflash 53/91, KESS3, Flex",
    swRaw: "6519037742",
    hwRaw: "6519019401",
    displaySizeBytes: 4 * 1024 * 1024,
    tunes: [
      {
        suffix: "Stage1_DPF_EGR_Off_CSOK",
        title: "Stage 1 + DPF Off + EGR Off (Комтранс)",
        tags: ["Stage 1", "DPF Off", "EGR Off", "Vmax Off"],
        isCsCalculated: true,
        powerAfterHp: 165,
        torqueAfterNm: 380,
        priceRub: 5000,
        description: "Умеренный ресурсный тюнинг под коммерческую нагрузку, снижение расхода до 1.2 л.",
      },
      {
        suffix: "DPF_EGR_TVA_Off_NOCS",
        title: "DPF + EGR + TVA Off (сток мощность)",
        tags: ["DPF Off", "EGR Off", "TVA Off"],
        isCsCalculated: false,
        powerAfterHp: 129,
        torqueAfterNm: 305,
        priceRub: 3800,
        description: "Отключение сажи, EGR и дроссельной заслонки с возможностью снятия разъёмов.",
      },
    ],
  },
  {
    brand: "Toyota",
    brandSlug: "toyota",
    country: "Japan",
    model: "Camry",
    generation: "XV70 • 2.5 2AR-FE (181 л.с.)",
    engineCode: "2AR-FE",
    fuelType: "petrol",
    powerStockHp: 181,
    torqueStockNm: 231,
    ecuVendor: "Denso",
    ecuName: "Denso Gen2 R7F701202",
    ecuFamily: "Renesas RH850",
    readMethods: "PCMflash 35/46, BitBox Toyota Gen2",
    swRaw: "89663-33U21",
    hwRaw: "89661-33Z80",
    displaySizeBytes: 2.5 * 1024 * 1024,
    tunes: [
      {
        suffix: "Stage1_E2_CSOK",
        title: "Stage 1 + Euro-2 + Vmax Off",
        tags: ["Stage 1", "Euro-2", "Vmax Off"],
        isCsCalculated: true,
        powerAfterHp: 196,
        torqueAfterNm: 248,
        priceRub: 3500,
        description: "Откалиброваны фазы VVT-i, мягче работа 6-АКПП, снят ограничитель 210 км/ч.",
      },
      {
        suffix: "Euro2_CSOK",
        title: "Euro-2 (сток калибровки)",
        tags: ["Euro-2"],
        isCsCalculated: true,
        powerAfterHp: 181,
        torqueAfterNm: 231,
        priceRub: 2200,
        description: "Полноценное отключение контроля катализатора (P0420/P0430) и ДК2.",
      },
    ],
  },
  {
    brand: "Toyota",
    brandSlug: "toyota",
    country: "Japan",
    model: "Land Cruiser 200",
    generation: "J200 • 4.5D 1VD-FTV (249 л.с.)",
    engineCode: "1VD-FTV",
    fuelType: "diesel",
    powerStockHp: 249,
    torqueStockNm: 650,
    ecuVendor: "Denso",
    ecuName: "Denso Gen2 D76F0196F1",
    ecuFamily: "NEC 76F019x",
    readMethods: "PCMflash 35, BitBox, Toyota Flasher",
    swRaw: "89663-60X82",
    hwRaw: "89661-60W10",
    displaySizeBytes: 1.5 * 1024 * 1024,
    tunes: [
      {
        suffix: "Stage1_DPF_EGR_Off_CSOK",
        title: "Stage 1 + DPF Off + EGR Off",
        tags: ["Stage 1", "DPF Off", "EGR Off", "Vmax Off"],
        isCsCalculated: true,
        powerAfterHp: 325,
        torqueAfterNm: 790,
        priceRub: 6500,
        description: "Фирменный бездымный софт для 1VD-FTV, отключены оба клапана EGR и сажевые фильтры.",
      },
      {
        suffix: "Stage1_CSOK",
        title: "Stage 1 (с сохранением DPF)",
        tags: ["Stage 1", "Vmax Off"],
        isCsCalculated: true,
        powerAfterHp: 315,
        torqueAfterNm: 770,
        priceRub: 5200,
        description: "Поднятие мощности без вмешательства в систему выхлопа.",
      },
    ],
  },
  {
    brand: "Hyundai",
    brandSlug: "hyundai",
    country: "South Korea",
    model: "Solaris II",
    generation: "HCR • 1.6 G4FG (123 л.с.)",
    engineCode: "G4FG",
    fuelType: "petrol",
    powerStockHp: 123,
    torqueStockNm: 151,
    ecuVendor: "Bosch",
    ecuName: "Kefico/Bosch ME17.9.21",
    ecuFamily: "TriCore TC1724",
    readMethods: "PCMflash 19/71, BitBox, CombiLoader",
    swRaw: "FBG65C466F600C00",
    hwRaw: "39101-2BHA0",
    displaySizeBytes: 1.5 * 1024 * 1024,
    tunes: [
      {
        suffix: "Stage1_E2_CSOK",
        title: "Stage 1 + Euro-2 (Dynamic)",
        tags: ["Stage 1", "Euro-2"],
        isCsCalculated: true,
        powerAfterHp: 134,
        torqueAfterNm: 164,
        priceRub: 1800,
        description: "Мгновенный отклик с низов, ровная работа на АИ-92/95, отключён второй ДК.",
      },
      {
        suffix: "Euro2_NoImmo_CSOK",
        title: "Euro-2 + Immo Off",
        tags: ["Euro-2", "Immo Off"],
        isCsCalculated: true,
        powerAfterHp: 123,
        torqueAfterNm: 151,
        priceRub: 2500,
        description: "Евро-2 с отключённым штатным иммобилайзером для подменного ЭБУ.",
      },
    ],
  },
  {
    brand: "Hyundai",
    brandSlug: "hyundai",
    country: "South Korea",
    model: "Santa Fe",
    generation: "TM • 2.2 CRDi D4HB (200 л.с.)",
    engineCode: "D4HB",
    fuelType: "diesel",
    powerStockHp: 200,
    torqueStockNm: 440,
    ecuVendor: "Bosch",
    ecuName: "Bosch EDC17C57",
    ecuFamily: "TriCore TC1793",
    readMethods: "PCMflash 71, BitBox, KTAG",
    swRaw: "10SW041928",
    hwRaw: "0281-034-211",
    displaySizeBytes: 4 * 1024 * 1024,
    tunes: [
      {
        suffix: "Stage1_DPF_EGR_Off_CSOK",
        title: "Stage 1 + DPF Off + EGR Off",
        tags: ["Stage 1", "DPF Off", "EGR Off"],
        isCsCalculated: true,
        powerAfterHp: 238,
        torqueAfterNm: 515,
        priceRub: 5000,
        description: "Проверено на 8-АКПП, без дыма под полной нагрузкой.",
      },
      {
        suffix: "Stage1_CSOK",
        title: "Stage 1 (экология на месте)",
        tags: ["Stage 1"],
        isCsCalculated: true,
        powerAfterHp: 235,
        torqueAfterNm: 510,
        priceRub: 3900,
        description: "Безопасное увеличение отдачи при исправном сажевом фильтре.",
      },
    ],
  },
  {
    brand: "Kia",
    brandSlug: "kia",
    country: "South Korea",
    model: "K5",
    generation: "DL3 • 2.5 GDI G4KN (194 л.с.)",
    engineCode: "G4KN",
    fuelType: "petrol",
    powerStockHp: 194,
    torqueStockNm: 246,
    ecuVendor: "Siemens/Continental",
    ecuName: "Continental SIM2K-251",
    ecuFamily: "TriCore TC1782",
    readMethods: "CombiLoader, BitBox, PCMflash 30/53",
    swRaw: "DL3R25MS0C2A",
    hwRaw: "39110-2S140",
    displaySizeBytes: 2.5 * 1024 * 1024,
    tunes: [
      {
        suffix: "Stage1_E2_CSOK",
        title: "Stage 1 + Euro-2",
        tags: ["Stage 1", "Euro-2", "Vmax Off"],
        isCsCalculated: true,
        powerAfterHp: 210,
        torqueAfterNm: 264,
        priceRub: 4200,
        description: "Устранена задержка при кикдауне, улучшена эластичность в среднем диапазоне.",
      },
      {
        suffix: "Euro2_NOCS",
        title: "Euro-2 (сток)",
        tags: ["Euro-2"],
        isCsCalculated: false,
        powerAfterHp: 194,
        torqueAfterNm: 246,
        priceRub: 2800,
        description: "Удалён мониторинг нейтрализатора и ДК2, контрольную сумму пересчитывает загрузчик.",
      },
    ],
  },
  {
    brand: "Kia",
    brandSlug: "kia",
    country: "South Korea",
    model: "Rio IV",
    generation: "FB • 1.6 G4FG (123 л.с.)",
    engineCode: "G4FG",
    fuelType: "petrol",
    powerStockHp: 123,
    torqueStockNm: 151,
    ecuVendor: "Bosch",
    ecuName: "Kefico/Bosch ME17.9.21",
    ecuFamily: "TriCore TC1724",
    readMethods: "PCMflash 19/71, BitBox, CombiLoader",
    swRaw: "FBX65C4D6F600C01",
    hwRaw: "39108-2BGA5",
    displaySizeBytes: 1.5 * 1024 * 1024,
    tunes: [
      {
        suffix: "Stage1_E2_CSOK",
        title: "Stage 1 + Euro-2 (под ГБО/бензин)",
        tags: ["Stage 1", "Euro-2"],
        isCsCalculated: true,
        powerAfterHp: 134,
        torqueAfterNm: 164,
        priceRub: 1800,
        description: "Комфортная езда в городе, мягкое переключение передач АКПП.",
      },
    ],
  },
  {
    brand: "LADA",
    brandSlug: "lada",
    country: "Russia",
    model: "Vesta",
    generation: "GFL • 1.6 21129 (106 л.с.)",
    engineCode: "VAZ-21129",
    fuelType: "petrol",
    powerStockHp: 106,
    torqueStockNm: 148,
    ecuVendor: "Itelma",
    ecuName: "Itelma M86",
    ecuFamily: "Infineon XC2768",
    readMethods: "CombiLoader, ScanMaster CAN, OpenBox",
    swRaw: "I765BH03",
    hwRaw: "8450009058",
    displaySizeBytes: 1088 * 1024,
    tunes: [
      {
        suffix: "Stage1_E2_CSOK",
        title: "Stage 1 + Euro-2 (анти-дёрганье)",
        tags: ["Stage 1", "Euro-2"],
        isCsCalculated: true,
        powerAfterHp: 116,
        torqueAfterNm: 160,
        priceRub: 1200,
        description: "Устранены клевки на 1–2 передаче, ровный холостой ход, включение вентилятора 98°C.",
      },
      {
        suffix: "Euro2_NoImmo_CSOK",
        title: "Euro-2 + Immo Off",
        tags: ["Euro-2", "Immo Off"],
        isCsCalculated: true,
        powerAfterHp: 106,
        torqueAfterNm: 148,
        priceRub: 1500,
        description: "Отключены ДК2 и иммобилайзер, заводская динамика.",
      },
    ],
  },
  {
    brand: "LADA",
    brandSlug: "lada",
    country: "Russia",
    model: "Niva Travel",
    generation: "2123 • 1.7 2123 (80 л.с.)",
    engineCode: "VAZ-2123",
    fuelType: "petrol",
    powerStockHp: 80,
    torqueStockNm: 127,
    ecuVendor: "Bosch",
    ecuName: "Bosch ME17.9.71",
    ecuFamily: "TriCore TC1724",
    readMethods: "PCMflash 71, CombiLoader BSL/OBD",
    swRaw: "10SW051294",
    hwRaw: "0261S12490",
    displaySizeBytes: 1.5 * 1024 * 1024,
    tunes: [
      {
        suffix: "Stage1_E2_CSOK",
        title: "Stage 1 + Euro-2 (тяга внатяг)",
        tags: ["Stage 1", "Euro-2"],
        isCsCalculated: true,
        powerAfterHp: 88,
        torqueAfterNm: 139,
        priceRub: 1500,
        description: "Уверенная тяга на малых оборотах для бездорожья, снижен порог вентиляторов.",
      },
    ],
  },
  {
    brand: "Geely",
    brandSlug: "geely",
    country: "China",
    model: "Monjaro",
    generation: "KX11 • 2.0T JLH-4G20TDB (238 л.с.)",
    engineCode: "JLH-4G20TDB",
    fuelType: "petrol",
    powerStockHp: 238,
    torqueStockNm: 350,
    ecuVendor: "Bosch",
    ecuName: "Bosch MG1US008",
    ecuFamily: "MG1 SPC58",
    readMethods: "BitBox, CombiLoader, PCMflash 89",
    swRaw: "10SW094511",
    hwRaw: "0261S28701",
    displaySizeBytes: 4 * 1024 * 1024,
    tunes: [
      {
        suffix: "Stage1_CSOK",
        title: "Stage 1 (АИ-95/98, Aisin 8AT)",
        tags: ["Stage 1", "Vmax Off"],
        isCsCalculated: true,
        powerAfterHp: 278,
        torqueAfterNm: 425,
        priceRub: 7000,
        description: "Откатанная калибровка без детонации, снят лимит скорости 215 км/ч.",
      },
      {
        suffix: "Stage1_E2_CSOK",
        title: "Stage 1 + Euro-2",
        tags: ["Stage 1", "Euro-2", "Vmax Off"],
        isCsCalculated: true,
        powerAfterHp: 280,
        torqueAfterNm: 430,
        priceRub: 8000,
        description: "Увеличение мощности + полноценный перевод на Евро-2.",
      },
    ],
  },
  {
    brand: "Haval",
    brandSlug: "haval",
    country: "China",
    model: "Jolion",
    generation: "I • 1.5T GW4G15K (143 л.с.)",
    engineCode: "GW4G15K",
    fuelType: "petrol",
    powerStockHp: 143,
    torqueStockNm: 210,
    ecuVendor: "Delphi",
    ecuName: "Delphi MT92.1",
    ecuFamily: "TriCore TC1782",
    readMethods: "CombiLoader, BitBox, PCMflash 51",
    swRaw: "3612100XEG72_U4B2",
    hwRaw: "28694312",
    displaySizeBytes: 2.5 * 1024 * 1024,
    tunes: [
      {
        suffix: "Stage1_CSOK",
        title: "Stage 1 (убран провал на старте)",
        tags: ["Stage 1"],
        isCsCalculated: true,
        powerAfterHp: 168,
        torqueAfterNm: 255,
        priceRub: 4000,
        description: "Ликвидирована задержка при трогании с 7DCT, эластичный разгон.",
      },
      {
        suffix: "Stage1_E2_CSOK",
        title: "Stage 1 + Euro-2",
        tags: ["Stage 1", "Euro-2"],
        isCsCalculated: true,
        powerAfterHp: 170,
        torqueAfterNm: 258,
        priceRub: 4800,
        description: "Тюн-версия с программным отключением катализатора и ДК2.",
      },
    ],
  },
  {
    brand: "Renault",
    brandSlug: "renault",
    country: "France",
    model: "Duster II",
    generation: "HM • 1.5 dCi K9K (109 л.с.)",
    engineCode: "K9K874",
    fuelType: "diesel",
    powerStockHp: 109,
    torqueStockNm: 240,
    ecuVendor: "Siemens/Continental",
    ecuName: "Continental SID310",
    ecuFamily: "TriCore TC1791",
    readMethods: "PCMflash 22/53, BitBox, CombiLoader",
    swRaw: "237107845R_237619102S",
    hwRaw: "237106622R",
    displaySizeBytes: 3 * 1024 * 1024,
    tunes: [
      {
        suffix: "Stage1_DPF_EGR_Off_CSOK",
        title: "Stage 1 + DPF Off + EGR Off",
        tags: ["Stage 1", "DPF Off", "EGR Off"],
        isCsCalculated: true,
        powerAfterHp: 132,
        torqueAfterNm: 290,
        priceRub: 3500,
        description: "Отличная экономичность и уверенная тяга на 5–6 передачах, DPF/EGR отключены.",
      },
      {
        suffix: "DPF_EGR_Off_CSOK",
        title: "DPF Off + EGR Off (сток)",
        tags: ["DPF Off", "EGR Off"],
        isCsCalculated: true,
        powerAfterHp: 109,
        torqueAfterNm: 240,
        priceRub: 2500,
        description: "Корректное отключение сажи и EGR без тюнинга.",
      },
    ],
  },
  {
    brand: "Ford",
    brandSlug: "ford",
    country: "USA",
    model: "Focus III",
    generation: "C346 • 1.6 Ti-VCT (125 л.с.)",
    engineCode: "PNDA",
    fuelType: "petrol",
    powerStockHp: 125,
    torqueStockNm: 159,
    ecuVendor: "Siemens/Continental",
    ecuName: "Continental EMS2204",
    ecuFamily: "TriCore TC1738",
    readMethods: "PCMflash 1, UCDS, ADS",
    swRaw: "BV61-14C204-CPK",
    hwRaw: "BV61-12A650-CP",
    displaySizeBytes: 2 * 1024 * 1024,
    tunes: [
      {
        suffix: "Stage1_E2_CSOK",
        title: "Stage 1 + Euro-2",
        tags: ["Stage 1", "Euro-2"],
        isCsCalculated: true,
        powerAfterHp: 135,
        torqueAfterNm: 170,
        priceRub: 2000,
        description: "Стабильный разгон без подёргиваний PowerShift, полный перевод на Евро-2.",
      },
    ],
  },
];

export async function ensurePgTrgmIndexes() {
  const client = await pool.connect();
  try {
    await client.query(`CREATE EXTENSION IF NOT EXISTS pg_trgm;`);
    await client.query(`CREATE EXTENSION IF NOT EXISTS "uuid-ossp";`);
    await client.query(
      `CREATE INDEX IF NOT EXISTS idx_stocks_sw_norm_trgm ON stocks USING gin (sw_norm gin_trgm_ops);`
    );
    await client.query(
      `CREATE INDEX IF NOT EXISTS idx_stocks_hw_norm_trgm ON stocks USING gin (hw_norm gin_trgm_ops);`
    );
    await client.query(
      `CREATE INDEX IF NOT EXISTS idx_stocks_cal_id_trgm ON stocks USING gin (cal_id gin_trgm_ops);`
    );
    await client.query(
      `CREATE INDEX IF NOT EXISTS idx_tunes_tags_gin ON tunes USING gin (tags);`
    );
  } finally {
    client.release();
  }
}

export async function seedDatabase(): Promise<{
  brandsCount: number;
  stocksCount: number;
  tunesCount: number;
}> {
  await ensurePgTrgmIndexes();

  // Upsert demo Telegram master user (also admin for Console preview)
  const demoTgId = 774210985;
  let [demoUser] = await db
    .select()
    .from(users)
    .where(eq(users.telegramId, demoTgId))
    .limit(1);

  if (!demoUser) {
    [demoUser] = await db
      .insert(users)
      .values({
        telegramId: demoTgId,
        username: "master_diag_77",
        firstName: "Алексей",
        lastName: "Морозов",
        languageCode: "ru",
        role: "admin",
        isTelegramVerified: false,
      })
      .returning();
  }

  let firstBmwTuneId: number | null = null;
  let camryTuneId: number | null = null;

  for (const spec of SEED_CATALOG) {
    // 1. Brand
    await db
      .insert(brands)
      .values({
        name: spec.brand,
        slug: spec.brandSlug,
        country: spec.country,
      })
      .onConflictDoNothing({ target: brands.slug });

    const [brand] = await db
      .select()
      .from(brands)
      .where(eq(brands.slug, spec.brandSlug))
      .limit(1);

    // 2. Model
    await db
      .insert(models)
      .values({
        brandId: brand.id,
        name: spec.model,
        generation: spec.generation,
        engineCode: spec.engineCode,
        fuelType: spec.fuelType,
        powerStockHp: spec.powerStockHp,
        torqueStockNm: spec.torqueStockNm,
      })
      .onConflictDoNothing({
        target: [models.brandId, models.name, models.generation],
      });

    const [model] = await db
      .select()
      .from(models)
      .where(
        sql`${models.brandId} = ${brand.id} AND ${models.name} = ${spec.model} AND ${models.generation} = ${spec.generation}`
      )
      .limit(1);

    // 3. ECU
    await db
      .insert(ecus)
      .values({
        vendor: spec.ecuVendor,
        name: spec.ecuName,
        family: spec.ecuFamily,
        readMethods: spec.readMethods,
      })
      .onConflictDoNothing({ target: ecus.name });

    const [ecu] = await db
      .select()
      .from(ecus)
      .where(eq(ecus.name, spec.ecuName))
      .limit(1);

    // 4. Stock file & DB record
    const swNorm = normalizeIdentifier(spec.swRaw);
    const hwNorm = normalizeIdentifier(spec.hwRaw);
    const vehicleLabel = `${spec.brand} ${spec.model} ${spec.generation}`;
    const safeModel = spec.model.replace(/[^a-zA-Z0-9]+/g, "_");
    const safeEcu = spec.ecuName.replace(/[^a-zA-Z0-9]+/g, "_");
    const safeSw = spec.swRaw.replace(/[^a-zA-Z0-9_-]+/g, "_");
    const folderRel = `${spec.brandSlug}/${safeModel}/${safeEcu}/${safeSw}`;
    const stockFileName = `${spec.brand}_${safeModel}_${safeEcu}_${safeSw}_ORI.bin`;
    const stockRelPath = `${folderRel}/${stockFileName}`;

    const stockDisk = ensureFirmwareFileOnDisk(stockRelPath, () =>
      buildDeterministicFirmwareBuffer({
        seedKey: `STOCK:${spec.brandSlug}:${safeModel}:${spec.swRaw}:${spec.hwRaw}`,
        ecuName: spec.ecuName,
        vehicleLabel,
        swRaw: spec.swRaw,
        hwRaw: spec.hwRaw,
        calId: spec.calId,
        kind: "STOCK",
      })
    );

    await db
      .insert(stocks)
      .values({
        modelId: model.id,
        ecuId: ecu.id,
        swRaw: spec.swRaw,
        swNorm,
        hwRaw: spec.hwRaw,
        hwNorm,
        calId: spec.calId ?? null,
        stockSha256: stockDisk.sha256,
        fileSizeBytes: stockDisk.sizeBytes,
        displaySizeBytes: spec.displaySizeBytes,
        fileName: stockFileName,
        filePath: stockRelPath,
        notes: spec.notes ?? null,
      })
      .onConflictDoNothing({ target: stocks.stockSha256 });

    const [stock] = await db
      .select()
      .from(stocks)
      .where(eq(stocks.stockSha256, stockDisk.sha256))
      .limit(1);

    // 5. Tune files & deterministic author assignment via SHA-256 mod 8
    for (const t of spec.tunes) {
      const tuneFileName = `${spec.brand}_${safeModel}_${safeEcu}_${safeSw}_${t.suffix}.bin`;
      const tuneRelPath = `${folderRel}/${tuneFileName}`;

      // Pre-compute deterministic base hash to derive stable author name
      const preHash = crypto
        .createHash("sha256")
        .update(`TUNE_PRE:${stockDisk.sha256}:${t.suffix}`)
        .digest("hex");
      const baseBuf = buildDeterministicFirmwareBuffer({
        seedKey: `TUNE:${stockDisk.sha256}:${t.suffix}`,
        ecuName: spec.ecuName,
        vehicleLabel,
        swRaw: spec.swRaw,
        hwRaw: spec.hwRaw,
        calId: spec.calId,
        kind: "TUNE",
        tags: t.tags,
        authorName: pickAuthorDeterministic(preHash),
      });

      const tuneDisk = ensureFirmwareFileOnDisk(tuneRelPath, () => baseBuf);
      // Strict deterministic calibrator assignment directly from final file SHA-256
      const authorName = pickAuthorDeterministic(tuneDisk.sha256);

      await db
        .insert(tunes)
        .values({
          stockId: stock.id,
          title: t.title,
          tags: t.tags,
          isCsCalculated: t.isCsCalculated,
          powerAfterHp: t.powerAfterHp ?? null,
          torqueAfterNm: t.torqueAfterNm ?? null,
          priceRub: t.priceRub,
          fileName: tuneFileName,
          filePath: tuneRelPath,
          tuneSha256: tuneDisk.sha256,
          fileSizeBytes: tuneDisk.sizeBytes,
          displaySizeBytes: spec.displaySizeBytes,
          authorName,
          description: t.description,
          isActive: true,
        })
        .onConflictDoNothing({ target: tunes.tuneSha256 });

      const [tuneRow] = await db
        .select({ id: tunes.id })
        .from(tunes)
        .where(eq(tunes.tuneSha256, tuneDisk.sha256))
        .limit(1);

      if (spec.swRaw === "1037523456" && t.suffix === "Stage1_DPF_EGR_Off_CSOK") {
        firstBmwTuneId = tuneRow?.id ?? null;
      }
      if (spec.swRaw === "89663-33U21" && t.suffix === "Stage1_E2_CSOK") {
        camryTuneId = tuneRow?.id ?? null;
      }
    }
  }

  // 6. Seed 2 realistic demo orders (1 active w/ 2/2 downloads, 1 exhausted 0/2 for 410 Gone demo)
  if (firstBmwTuneId) {
    const existingOrder1 = await db
      .select()
      .from(orders)
      .where(eq(orders.invId, 100421))
      .limit(1);

    if (!existingOrder1[0]) {
      const [ord1] = await db
        .insert(orders)
        .values({
          invId: 100421,
          userId: demoUser.id,
          tuneId: firstBmwTuneId,
          amountRub: 6000,
          status: "paid",
          paymentProvider: "robokassa",
          paidAt: new Date(Date.now() - 25 * 60 * 1000),
          botNotifiedAt: new Date(Date.now() - 25 * 60 * 1000),
          createdAt: new Date(Date.now() - 28 * 60 * 1000),
        })
        .returning();

      const tok1 = "demo_active_bmw_f30_edc17c50_1037523456";
      await db
        .insert(downloadTokens)
        .values({
          token: tok1,
          orderId: ord1.id,
          userId: demoUser.id,
          maxDownloads: 2,
          downloadsCount: 0,
          expiresAt: new Date(Date.now() + 23.5 * 60 * 60 * 1000),
        })
        .onConflictDoNothing({ target: downloadTokens.orderId });

      await db.insert(botMessages).values({
        recipientType: "user_dm",
        userId: demoUser.id,
        orderId: ord1.id,
        title: "Оплата заказа #100421 подтверждена",
        body: "BMW 320d • Bosch EDC17C50\nСофт: 1037523456\nРешение: Stage 1 + DPF Off + EGR Off\nСумма: 6 000 ₽\n\nСсылка действует 24 часа (ровно 2 попытки скачивания).",
        actionUrl: `/api/download/${tok1}`,
        actionLabel: "Скачать файл .bin (2 попытки)",
        deliveryStatus: "simulated",
        createdAt: new Date(Date.now() - 25 * 60 * 1000),
      });
    }
  }

  if (camryTuneId) {
    const existingOrder2 = await db
      .select()
      .from(orders)
      .where(eq(orders.invId, 100389))
      .limit(1);

    if (!existingOrder2[0]) {
      const [ord2] = await db
        .insert(orders)
        .values({
          invId: 100389,
          userId: demoUser.id,
          tuneId: camryTuneId,
          amountRub: 3500,
          status: "paid",
          paymentProvider: "robokassa",
          paidAt: new Date(Date.now() - 30 * 60 * 60 * 1000),
          botNotifiedAt: new Date(Date.now() - 30 * 60 * 60 * 1000),
          createdAt: new Date(Date.now() - 31 * 60 * 60 * 1000),
        })
        .returning();

      await db
        .insert(downloadTokens)
        .values({
          token: "demo_expired_camry_xv70_8966333u21",
          orderId: ord2.id,
          userId: demoUser.id,
          maxDownloads: 2,
          downloadsCount: 2,
          expiresAt: new Date(Date.now() - 6 * 60 * 60 * 1000),
          lastDownloadedAt: new Date(Date.now() - 29 * 60 * 60 * 1000),
        })
        .onConflictDoNothing({ target: downloadTokens.orderId });
    }
  }

  // 7. Seed 2 realistic rare-stock analytics requests in custom_requests
  const [{ cnt: reqCnt }] = await db
    .select({ cnt: sql<number>`count(*)::int` })
    .from(customRequests);

  if (reqCnt === 0) {
    const [req1] = await db
      .insert(customRequests)
      .values({
        userId: demoUser.id,
        swQuery: "10SW088741",
        hwQuery: "0281037112",
        vehicleInfo: "Volvo XC90 II 2.0 D5 (D4204T23) • Bosch MD1CS089",
        requestedOptions: ["Stage 1", "AdBlue / SCR Off"],
        comment: "Считано Flex в Bench, в каталоге пока не нашлось. Для пополнения базы.",
        fileName: "Volvo_XC90_MD1CS089_10SW088741_ORI.bin",
        fileSizeBytes: 8388608,
        fileSha256: crypto
          .createHash("sha256")
          .update("Volvo_XC90_MD1CS089_10SW088741_ORI.bin")
          .digest("hex"),
        detectedIds: ["10SW088741", "0281037112"],
        contactInfo: "@master_diag_77",
        status: "new",
        forwardedToTelegram: true,
        createdAt: new Date(Date.now() - 4 * 60 * 60 * 1000),
      })
      .returning();

    await db.insert(customRequests).values({
      userId: demoUser.id,
      swQuery: "89663-0E491",
      hwQuery: "89661-0E880",
      vehicleInfo: "Lexus RX350 (AL20) 3.5 2GR-FKS • Denso Gen3",
      requestedOptions: ["Euro-2"],
      comment: "Свежее дилерское обновление, удалили каты.",
      fileName: "Lexus_RX350_89663-0E491_VR.bin",
      fileSizeBytes: 4194304,
      fileSha256: crypto
        .createHash("sha256")
        .update("Lexus_RX350_89663-0E491_VR.bin")
        .digest("hex"),
      detectedIds: ["89663-0E491", "89661-0E880"],
      contactInfo: "@lexus_box_spb",
      status: "reviewed",
      forwardedToTelegram: true,
      createdAt: new Date(Date.now() - 19 * 60 * 60 * 1000),
    });

    if (req1) {
      await db.insert(botMessages).values({
        recipientType: "admin_chat",
        userId: demoUser.id,
        requestId: req1.id,
        title: `Запрос редкого софта #${req1.id} (аналитика спроса)`,
        body: "Авто: Volvo XC90 II 2.0 D5 • Bosch MD1CS089\nSW: 10SW088741 | HW: 0281037112\nОпции: Stage 1, AdBlue / SCR Off\nКонтакт: @master_diag_77\nФайл: Volvo_XC90_MD1CS089_10SW088741_ORI.bin\n\nБез срочных обязательств — отправлено бесшумно.",
        deliveryStatus: "simulated",
        createdAt: new Date(Date.now() - 4 * 60 * 60 * 1000),
      });
    }
  }

  const [{ cnt: brandsCount }] = await db
    .select({ cnt: sql<number>`count(*)::int` })
    .from(brands);
  const [{ cnt: stocksCount }] = await db
    .select({ cnt: sql<number>`count(*)::int` })
    .from(stocks);
  const [{ cnt: tunesCount }] = await db
    .select({ cnt: sql<number>`count(*)::int` })
    .from(tunes);

  return { brandsCount, stocksCount, tunesCount };
}

let seedPromise: Promise<void> | null = null;

export async function ensureSeededOnce() {
  if (!seedPromise) {
    seedPromise = (async () => {
      try {
        const [{ cnt }] = await db
          .select({ cnt: sql<number>`count(*)::int` })
          .from(tunes);
        if (cnt === 0) {
          await seedDatabase();
        }
        // Community layer is idempotent and also upgrades already-populated archives.
        await upgradeCatalogCommunity();
      } catch (err) {
        seedPromise = null;
        throw err;
      }
    })();
  }
  await seedPromise;
}
