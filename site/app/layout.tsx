import StudioMotion from '@/components/studio-motion';
import './studio-motion.css';
import type { Metadata } from "next";
import "./globals.css";
import { LanguageProvider } from "@/components/language";
import "./glass-theme.css";
import "./food.css";
import "./shared-food.css";
import "./record-filters.css";
import "./meal-diary.css";
import "./lucian.css";
import "./mobile-meal.css";
import "./photography.css";
import "./nutrition-coach.css";
import "./training.css";
import "./language.css";
import "./mobile-inputs.css";
import "./experience.css";
import "./daily-share.css";
import "./space-shell.css";
import "./private-assistant.css";
import "./assistant-travel.css";
import LucianEffects from '@/components/lucian-effects';

export const metadata: Metadata = {
  title: "松间 · Life Studio",
  description: "收藏生活的细节，记录远方的光。个人生活管理与摄影作品集。",
  icons: {
    icon: "/favicon.svg",
    shortcut: "/favicon.svg",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body className="antialiased"><LanguageProvider>{children}<LucianEffects /><StudioMotion /></LanguageProvider></body>
    </html>
  );
}
import "./module-simplicity.css";
