import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Chron_0V4 // AI Daily Copilot",
  description:
    "Chron_0V4: tu copiloto IA personal para organizar tu día, semana, hábitos y proyectos con memoria persistente.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="es" className="h-full dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500;600;700&family=Press+Start+2P&family=Silkscreen:wght@400;700&family=VT323&display=swap"
          rel="stylesheet"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-full flex flex-col bg-[#0d0d14] text-[#e2e0ed] selection:bg-[#7c3aed] selection:text-white font-mono antialiased">
        {children}
      </body>
    </html>
  );
}
