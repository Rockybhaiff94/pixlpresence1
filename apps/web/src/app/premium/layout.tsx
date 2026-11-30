import type { Metadata } from "next";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata({
  title: "Studio Pro — Custom RPC Layouts & Media Unlock",
  description:
    "Unlock Pixel.gg Studio custom Discord Rich Presence layouts, animated video/GIF backgrounds, verified badges, and advanced visual effects.",
  path: "/premium",
  keywords: [
    "pixel.gg studio pro",
    "custom discord rpc layout",
    "animated bio background",
    "pixel.gg features",
  ],
});

export default function PremiumLayout({ children }: { children: React.ReactNode }) {
  return children;
}
