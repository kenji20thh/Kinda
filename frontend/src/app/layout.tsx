// src/app/layout.tsx
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { siteConfig } from "@/config/site.config";
import ClientRoot from "./ClientRoot"; // <--- استورد ClientRoot

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],  
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: siteConfig.siteName,
  description: "Share posts, chat and join groups.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased glass-page min-h-screen`}
      >
        <ClientRoot>{children}</ClientRoot> {/* ClientRoot */}
      </body>
    </html>
  );
}
