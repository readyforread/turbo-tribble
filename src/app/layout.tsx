import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { BrandSprite } from "@/components/BrandSprite";
import "./globals.css";

export const metadata: Metadata = {
  title: "FlashVault — Каталог калибровок ЭБУ",
  description:
    "База заводских и авторских калибровок ЭБУ по SW/HW с проверкой межкарточных нулей: поиск по номеру, подбор по сток-дампу, покупка и выдача файла.",
  applicationName: "FlashVault",
  keywords: [
    "чип-тюнинг",
    "прошивки ЭБУ",
    "калибровки",
    "сток дамп",
    "SW HW",
    "Stage 1",
    "DPF Off",
    "EGR Off",
  ],
  openGraph: {
    type: "website",
    locale: "ru_RU",
    siteName: "FlashVault",
    title: "FlashVault — Каталог калибровок ЭБУ",
    description:
      "База заводских и авторских калибровок ЭБУ по SW/HW с проверкой межкарточных нулей.",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#101318" },
    { media: "(prefers-color-scheme: light)", color: "#f2f4f7" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru" data-theme="dark" suppressHydrationWarning>
      <body className="font-sans antialiased overflow-x-hidden selection:bg-sky-500/30">
        <BrandSprite />
        {children}
      </body>
    </html>
  );
}
