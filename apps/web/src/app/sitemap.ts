import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/seo";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = getSiteUrl();
  const now = new Date();

  const staticRoutes: Array<{
    path: string;
    changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"];
    priority: number;
  }> = [
    { path: "/", changeFrequency: "daily", priority: 1.0 },
    { path: "/rpc", changeFrequency: "weekly", priority: 0.9 },
    { path: "/templates", changeFrequency: "daily", priority: 0.9 },
    { path: "/pricing", changeFrequency: "weekly", priority: 0.85 },
    { path: "/premium", changeFrequency: "weekly", priority: 0.8 },
    { path: "/compare", changeFrequency: "monthly", priority: 0.8 },
    { path: "/inventory", changeFrequency: "weekly", priority: 0.75 },
    { path: "/image-host", changeFrequency: "weekly", priority: 0.75 },
    { path: "/leaderboard", changeFrequency: "daily", priority: 0.75 },
    { path: "/privacy", changeFrequency: "yearly", priority: 0.3 },
    { path: "/terms", changeFrequency: "yearly", priority: 0.3 },
  ];

  const exemplarProfiles = ["hris", "azre", "carl"];
  const profileSet = new Set<string>(exemplarProfiles);

  const apiBase = (
    process.env.NEXT_PUBLIC_API_URL ||
    process.env.API_URL ||
    "http://localhost:3001"
  )
    .trim()
    .replace(/\/+$/, "");

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    const res = await fetch(`${apiBase}/api/leaderboard?sort=ALL_TIME&limit=50`, {
      next: { revalidate: 3600 },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (res.ok) {
      const data = await res.json();
      const entries = Array.isArray(data?.leaderboard)
        ? data.leaderboard
        : Array.isArray(data?.entries)
          ? data.entries
          : [];
      for (const entry of entries) {
        const uname = typeof entry?.username === "string" ? entry.username.trim() : "";
        if (uname && /^[a-zA-Z0-9._-]+$/.test(uname)) {
          profileSet.add(uname);
        }
      }
    }
  } catch {
    // Fallback safely to exemplarProfiles if API is offline during build
  }

  return [
    ...staticRoutes.map((route) => ({
      url: `${siteUrl}${route.path}`,
      lastModified: now,
      changeFrequency: route.changeFrequency,
      priority: route.priority,
    })),
    ...Array.from(profileSet).map((username) => ({
      url: `${siteUrl}/${encodeURIComponent(username)}`,
      lastModified: now,
      changeFrequency: "weekly" as const,
      priority: 0.65,
    })),
  ];
}
