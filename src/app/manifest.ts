import type { MetadataRoute } from "next";

/** Lets the phone install the app on the home screen with its own icon. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Nayara",
    short_name: "Nayara",
    lang: "pt-PT",
    start_url: "/",
    display: "standalone",
    background_color: "#f7f2e9",
    theme_color: "#d4838f",
    icons: [{ src: "/icon-512.png", sizes: "512x512", type: "image/png" }],
  };
}
