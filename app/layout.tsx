import type { Metadata, Viewport } from "next"
import { Figtree, Yeseva_One } from "next/font/google"

import "./globals.css"
import { strings } from "@/lib/strings"
import { cn } from "@/lib/utils"

// Downloaded at build time and served from this app, never from Google.
const figtree = Figtree({ subsets: ["latin"], variable: "--font-figtree" })
const yeseva = Yeseva_One({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-yeseva",
})

export const metadata: Metadata = {
  title: strings.appName,
  description: strings.description,
  appleWebApp: { title: strings.appName },
  robots: { index: false, follow: false },
}

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f5aabe" },
    { media: "(prefers-color-scheme: dark)", color: "#702039" },
  ],
}

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={cn("antialiased", figtree.variable, yeseva.variable)}
    >
      <body>{children}</body>
    </html>
  )
}
