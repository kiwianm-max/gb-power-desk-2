import type { Metadata } from "next";
import { Newsreader, Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";

const newsreader = Newsreader({
  subsets: ["latin"],
  variable: "--font-serif",
  display: "swap",
  style: ["normal", "italic"],
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "UK Power & Markets | Gas, Carbon & Grid Clearing",
  description:
    "Live Elexon BMRS half-hourly clearing prices, merit-order dispatch modeling, and clean spark spread analysis for Great Britain's electricity market. Built by Akira Nakajima Mizrahi.",
  openGraph: {
    title: "Gas dictates the clearing price of British electricity",
    description:
      "Interactive UK wholesale electricity market monitor and marginal-cost simulator powered by live Elexon BMRS telemetry.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en-GB"
      className={`${newsreader.variable} ${jakarta.variable} ${jetbrainsMono.variable} bg-[#0C0F14] text-[#EAE5DC]`}
    >
      <body className="min-h-screen bg-[#0C0F14] text-[#EAE5DC] antialiased selection:bg-[#36B5B5]/25 selection:text-[#EAE5DC]">
        {children}
      </body>
    </html>
  );
}