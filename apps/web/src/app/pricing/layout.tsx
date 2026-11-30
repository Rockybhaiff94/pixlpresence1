import type { Metadata } from "next";
import { createBreadcrumbJsonLd, createPageMetadata } from "@/lib/seo";

export const metadata: Metadata = createPageMetadata({
  title: "Pricing — Free & Lifetime Plans",
  description:
    "Compare Pixel.gg Free vs Lifetime Plan pricing (€7.99 one-time). Start free with bio links and PixelsRPC or unlock full Studio capabilities.",
  path: "/pricing",
  keywords: ["pixel.gg pricing", "free bio link plan", "lifetime bio link pricing"],
});

export default function PricingLayout({ children }: { children: React.ReactNode }) {
  const breadcrumb = createBreadcrumbJsonLd([
    { name: "Home", path: "/" },
    { name: "Pricing", path: "/pricing" },
  ]);
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumb) }}
      />
      {children}
    </>
  );
}
