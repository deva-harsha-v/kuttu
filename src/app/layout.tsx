import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_Telugu } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/Providers";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const notoTelugu = Noto_Sans_Telugu({
  subsets: ["telugu"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-telugu",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Kuttu (కుట్టు) — Digital Tailor's Register",
  description:
    "Mobile-first digital tailoring register for Indian boutiques and tailors.",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Kuttu కుట్టు",
  },
};

export const viewport: Viewport = {
  themeColor: "#6B1D2F",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${notoTelugu.variable}`}>
      <body className="min-h-dvh bg-[#FAF7F0] text-[#1E1B4B] antialiased selection:bg-[#EAB308]/40">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
