import type { Metadata } from "next";
import { Geist, Geist_Mono, DM_Sans, Space_Grotesk } from "next/font/google";
import "./globals.css";
import "reactflow/dist/style.css";
import { ClerkProvider } from "@clerk/nextjs";
import { ThemeProvider } from "@src/components/providers/ThemeProvider";
import { TRPCProvider } from "@src/components/providers/TRPCProvider";
import { ToastProvider } from "@src/components/ui/ToastProvider";
import { APP_NAME, APP_DESCRIPTION } from "@src/constants/app";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  variable: '--font-dm-sans',
  display: 'swap',
})

const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  variable: '--font-space-grotesk',
  display: 'swap',
})

export const metadata: Metadata = {
  title: APP_NAME,
  description: APP_DESCRIPTION,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <ClerkProvider>
      <html lang="en" suppressHydrationWarning className={`${dmSans.variable} ${spaceGrotesk.variable}`}>
        <body
          suppressHydrationWarning
          className={`${geistSans.variable} ${geistMono.variable} ${dmSans.className} antialiased`}
        >
          <ThemeProvider defaultTheme="dark" />
          <TRPCProvider>
            <ToastProvider />
            {children}
          </TRPCProvider>
        </body>
      </html>
    </ClerkProvider>
  );
}
