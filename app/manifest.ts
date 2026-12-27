import type { MetadataRoute } from "next"
import { strings } from "@/lib/strings"

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: strings.appName,
    short_name: strings.appName,
    description: strings.description,
    id: "/",
    start_url: "/",
    display: "standalone",
    background_color: "#f5aabe",
    theme_color: "#f5aabe",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  }
}
