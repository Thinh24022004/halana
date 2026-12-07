import "./globals.css";
import type { Metadata } from "next";
import React from "react";
import { Inter } from "next/font/google";
import PreferencesProvider from "@/components/providers/PreferencesProvider";
import { PREFERENCES_BOOT_SCRIPT } from "@/lib/preferences";

export const metadata: Metadata = {
  title: "HanalaFood",
  description: "HanalaFood web app",
};

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // suppressHydrationWarning: the boot script sets lang / class / font-size from Settings before hydration
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: PREFERENCES_BOOT_SCRIPT }} />
      </head>
      <body className="antialiased font-sans text-base leading-6 text-black">
        <PreferencesProvider />
        {children}
      </body>
    </html>
  );
}
