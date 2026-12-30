import type { MetadataRoute } from "next";

// One manifest for both languages: the only text is the name, which is the same in both.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Renewly",
    short_name: "Renewly",
    id: "/",
    start_url: "/",
    display: "standalone",
    background_color: "#edf1ee",
    theme_color: "#0b5a3a",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
