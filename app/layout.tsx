import type { Metadata } from "next";
import {
  Newsreader,
  Inter,
  JetBrains_Mono,
} from "next/font/google";
import "./globals.css";

const newsreader = Newsreader({
  subsets: ["latin"],
  weight: ["400", "500"],
  style: ["normal", "italic"],
  variable: "--font-serif",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "GB Wholesale Power & Marginal Pricing | Akira Nakajima Mizrahi",
  description:
    "Live Great Britain electricity clearing prices, marginal price-setter diagnostics, and clean spark spread modelling.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${newsreader.variable} ${inter.variable} ${jetbrainsMono.variable}`}
    >
      <body className="bg-[#090A0F] text-[#F1F5F9] font-sans antialiased selection:bg-[#38BDF8]/30 selection:text-white">
        {children}
      </body>
    </html>
  );
}