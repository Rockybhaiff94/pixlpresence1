import type { Metadata } from "next";
import { createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata({
  title: "Inventory",
  description:
    "Manage your Pixel.gg inventory, uploaded media assets, saved profile presets, and configuration history.",
  path: "/inventory",
});

export default function InventoryLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
