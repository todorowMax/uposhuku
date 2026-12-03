import type { MetadataRoute } from "next";

const manifest = (): MetadataRoute.Manifest => ({
  id: "/",
  name: "Findlyfy",
  short_name: "Findlyfy",
  lang: "uk",
  start_url: "/",
  scope: "/",
  display: "standalone",
  theme_color: "#03090d",
  background_color: "#03090d",
  icons: [
    { src: "/android-chrome-192x192.png", sizes: "192x192", type: "image/png", purpose: "any" },
    { src: "/android-chrome-512x512.png", sizes: "512x512", type: "image/png", purpose: "any" },
    { src: "/android-chrome-maskable-512x512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
});

export default manifest;
