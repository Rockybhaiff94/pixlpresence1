import { prisma } from "@discord-rpc/database";
import { canUploadCustomBadges, isWebsiteOwner } from "./entitlements";

export interface OfficialBadgeDef {
  id: string;
  name: string;
  description: string;
  category: string;
  rarity: "Legendary" | "Epic" | "Rare" | "Uncommon";
  icon: string;
  defaultColor: string;
  source?: "official" | "store" | "custom";
  imageUrl?: string;
  assetId?: string;
  isAnimated?: boolean;
}

export const OFFICIAL_BADGES: OfficialBadgeDef[] = [
  { id: "staff", name: "Staff", description: "Official Pixel.gg staff member (unlocked via Staff role)", category: "Staff", rarity: "Legendary", icon: "Shield", defaultColor: "#ef4444" },
  { id: "helper", name: "Helper", description: "Community support & helper (unlocked via Helper/Moderator role)", category: "Staff", rarity: "Rare", icon: "HeartHandshake", defaultColor: "#38bdf8" },
  { id: "premium", name: "Premium", description: "Pixel.gg Premium subscriber (unlocked via active Premium subscription)", category: "Entitlement", rarity: "Epic", icon: "Crown", defaultColor: "#f59e0b" },
  { id: "verified", name: "Verified", description: "Verified authentic digital identity", category: "Identity", rarity: "Rare", icon: "CheckCircle", defaultColor: "#ffffff" },
  { id: "donor", name: "Donator", description: "Unlocked upon completing your 1st qualifying donation", category: "Support", rarity: "Rare", icon: "Zap", defaultColor: "#eab308" },
  { id: "legendary_donator", name: "Legendary Donator", description: "Unlocked upon completing 50 qualifying donations", category: "Support", rarity: "Legendary", icon: "Crown", defaultColor: "#fbbf24" },
  { id: "legend", name: "Legend", description: "Awarded to distinguished Pixel.gg community legends", category: "Milestone", rarity: "Epic", icon: "Trophy", defaultColor: "#f59e0b" },
  { id: "legend_v", name: "Legend V", description: "Awarded to elite Tier-V Pixel.gg legends", category: "Milestone", rarity: "Legendary", icon: "Sparkles", defaultColor: "#a855f7" },
  { id: "image_host", name: "Image Hoster", description: "Unlocked upon hosting media via Pixel.gg Image Host", category: "Feature", rarity: "Uncommon", icon: "Image", defaultColor: "#a855f7" },
  { id: "developer", name: "Developer", description: "Official Pixel.gg developer badge; supports custom developer badge designs", category: "Developer", rarity: "Legendary", icon: "Code2", defaultColor: "#38bdf8" },
  { id: "artist", name: "Artist", description: "Automatically unlocked on your first successfully completed asset or template upload", category: "Creator", rarity: "Rare", icon: "Palette", defaultColor: "#ec4899" },
  { id: "gifter", name: "Gifter", description: "Generously gifted memberships to others", category: "Support", rarity: "Rare", icon: "Gift", defaultColor: "#ec4899" },
  { id: "domain_legend", name: "Domain Legend", description: "Connected a custom root domain", category: "Feature", rarity: "Rare", icon: "Globe", defaultColor: "#22c55e" },
  { id: "og", name: "OG", description: "Platform member since inception", category: "Special", rarity: "Legendary", icon: "Flame", defaultColor: "#f97316" },
  { id: "booster", name: "Server Booster", description: "Active Discord server booster", category: "Discord", rarity: "Rare", icon: "Sparkles", defaultColor: "#c084fc" },
  { id: "hon_gg", name: "Hon.gg", description: "Affiliated developer partner", category: "Partner", rarity: "Epic", icon: "Award", defaultColor: "#6366f1" },
  { id: "bug_hunter", name: "Bug Hunter", description: "Reported security or platform flaws", category: "Special", rarity: "Epic", icon: "Bug", defaultColor: "#10b981" },
  { id: "summer_2026", name: "Summer 2026", description: "Participant in Summer 2026 event", category: "Seasonal", rarity: "Uncommon", icon: "Sun", defaultColor: "#facc15" },
  { id: "easter_2026", name: "Easter 2026", description: "Found all hidden Easter eggs", category: "Seasonal", rarity: "Uncommon", icon: "Egg", defaultColor: "#f472b6" },
  { id: "christmas_2025", name: "Christmas 2025", description: "Holiday 2025 celebration badge", category: "Seasonal", rarity: "Uncommon", icon: "Gift", defaultColor: "#ef4444" },
  { id: "halloween_2025", name: "Halloween 2025", description: "Nightmare event 2025 badge", category: "Seasonal", rarity: "Uncommon", icon: "Ghost", defaultColor: "#fb923c" },
  { id: "the_million", name: "The Million", description: "Among first 1,000,000 profile claims", category: "Milestone", rarity: "Rare", icon: "Milestone", defaultColor: "#60a5fa" },
  { id: "winner", name: "1st Place Winner", description: "Champion of community showcase", category: "Tournament", rarity: "Legendary", icon: "Trophy", defaultColor: "#fbbf24" },
  { id: "second_place", name: "2nd Place", description: "Runner-up in community showcase", category: "Tournament", rarity: "Epic", icon: "Medal", defaultColor: "#cbd5e1" },
  { id: "third_place", name: "3rd Place", description: "Podium finisher in community showcase", category: "Tournament", rarity: "Rare", icon: "Award", defaultColor: "#d97706" },
  { id: "early_supporter", name: "Early Supporter", description: "Registered in the early beta cohort", category: "Milestone", rarity: "Epic", icon: "Star", defaultColor: "#a78bfa" },
];

export const PREDEFINED_BADGE_COLORS = new Set([
  "#ffffff",
  "#111116",
  "#ef4444",
  "#6366f1",
  "#22c55e",
  "#f59e0b",
]);

export function getUserOwnedBadgeIds(user: {
  id?: string | null;
  badges?: string | null;
  premiumStatus?: boolean;
  role?: string;
}): string[] {
  let ownedBadgeIds: string[] = [];
  try {
    const parsed = JSON.parse(user.badges || "[]");
    if (Array.isArray(parsed)) {
      ownedBadgeIds = parsed.filter((id): id is string => typeof id === "string" && id.trim().length > 0);
    }
  } catch {
    ownedBadgeIds = [];
  }

  if (user.premiumStatus && !ownedBadgeIds.includes("premium")) {
    ownedBadgeIds.push("premium");
  }
  if (user.role === "MODERATOR" && !ownedBadgeIds.includes("helper")) {
    ownedBadgeIds.push("helper");
  }
  if (isWebsiteOwner(user)) {
    for (const badge of OFFICIAL_BADGES) {
      if (!ownedBadgeIds.includes(badge.id)) {
        ownedBadgeIds.push(badge.id);
      }
    }
  }

  return Array.from(new Set(ownedBadgeIds));
}

/**
 * Idempotently grants a badge ID to a user's stored `badges` JSON array.
 * Returns true if the badge was newly added, false if already present or user not found.
 */
export async function grantBadgeIfMissing(userId: string, badgeId: string): Promise<boolean> {
  if (!userId || !badgeId) return false;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, badges: true },
  });
  if (!user) return false;

  let currentBadges: string[] = [];
  try {
    const parsed = JSON.parse(user.badges || "[]");
    if (Array.isArray(parsed)) {
      currentBadges = parsed.filter((id): id is string => typeof id === "string" && id.trim().length > 0);
    }
  } catch {
    currentBadges = [];
  }

  if (currentBadges.includes(badgeId)) {
    return false;
  }

  currentBadges.push(badgeId);
  await prisma.user.update({
    where: { id: userId },
    data: { badges: JSON.stringify(currentBadges) },
  });
  return true;
}

export interface CustomBadgeAssetRecord {
  id: string;
  fileName?: string | null;
  originalUrl: string;
  processedUrl?: string | null;
  isAnimated?: boolean;
  targetSlot?: string | null;
}

export function resolveUserBadgeInventory(
  user: {
    id?: string;
    badges?: string | null;
    premiumStatus?: boolean;
    nitroStatus?: number;
    role?: string;
  },
  customAssets: CustomBadgeAssetRecord[] = []
) {
  const ownedIds = getUserOwnedBadgeIds(user);
  const ownedSet = new Set(ownedIds);
  const ownerEntitled = isWebsiteOwner(user);
  const customEntitled = canUploadCustomBadges(user);

  const badges = OFFICIAL_BADGES.map((b) => ({
    ...b,
    source: b.source || ("official" as const),
    owned: ownedSet.has(b.id),
  }));

  // Store / Purchased badges: future integration point; never fabricate fake store items
  const storeBadges: Array<OfficialBadgeDef & { owned: boolean }> = [];

  const customBadges = customAssets.map((asset) => {
    const isDeveloperBadge = asset.targetSlot === "developer_badge";
    return {
      id: `custom:${asset.id}`,
      assetId: asset.id,
      name: asset.fileName ? asset.fileName.replace(/\.[^.]+$/, "") : isDeveloperBadge ? "Developer Badge" : "Custom Badge",
      description: isDeveloperBadge
        ? "Custom Developer badge design"
        : asset.isAnimated
          ? "Animated GIF custom badge"
          : "Custom uploaded badge",
      category: isDeveloperBadge ? "Developer" : "Custom",
      rarity: (isDeveloperBadge ? "Legendary" : "Epic") as "Legendary" | "Epic",
      icon: isDeveloperBadge ? "Code2" : "Image",
      defaultColor: isDeveloperBadge ? "#38bdf8" : "#ffffff",
      source: "custom" as const,
      imageUrl: asset.processedUrl || asset.originalUrl,
      isAnimated: Boolean(asset.isAnimated),
      owned: isDeveloperBadge ? ownerEntitled : customEntitled,
    };
  });

  return {
    badges,
    storeBadges,
    customBadges,
    canUploadCustomBadges: customEntitled,
    isOwner: ownerEntitled,
    ownedBadgeIds: ownedIds,
    totalCount: badges.length,
    ownedCount: badges.filter((b) => b.owned).length,
  };
}

export function validateBadgeOwnershipInDoc(
  doc: any,
  ownedBadgeIds: string[],
  isAdmin: boolean,
  ownedCustomAssets: CustomBadgeAssetRecord[] = [],
  canUseCustomBadges: boolean = false
): { valid: boolean; error?: string } {
  if (isAdmin || !doc || !Array.isArray(doc.nodes)) {
    return { valid: true };
  }

  const ownedSet = new Set(ownedBadgeIds);
  const customAssetIds = new Set(ownedCustomAssets.map((a) => a.id));
  const customAssetUrls = new Set(
    ownedCustomAssets.flatMap((a) => [a.processedUrl, a.originalUrl].filter((u): u is string => Boolean(u)))
  );

  for (const node of doc.nodes) {
    if (!node || typeof node !== "object") continue;
    const cfg = node.config || {};

    if (node.type === "name-text" && (typeof cfg.nameBadgeId === "string" || cfg.nameBadgeConfig)) {
      const badgeId = typeof cfg.nameBadgeId === "string" ? cfg.nameBadgeId.trim() : "";
      const nameCfg = cfg.nameBadgeConfig || {};
      const customUrl =
        (typeof cfg.nameBadgeCustomImageUrl === "string" && cfg.nameBadgeCustomImageUrl.trim()) ||
        (typeof nameCfg.iconUrl === "string" && nameCfg.iconUrl.trim()) ||
        "";
      const isCustom =
        cfg.nameBadgeSource === "custom" ||
        nameCfg.source === "custom" ||
        badgeId.startsWith("custom:") ||
        Boolean(customUrl);

      if (isCustom) {
        if (!canUseCustomBadges) {
          return {
            valid: false,
            error: "Custom uploaded badges require Pixel.gg Premium or an authorized staff role.",
          };
        }
        const rawAssetId =
          (typeof cfg.nameBadgeCustomAssetId === "string" && cfg.nameBadgeCustomAssetId.trim()) ||
          (typeof nameCfg.assetId === "string" && nameCfg.assetId.trim()) ||
          (badgeId.startsWith("custom:") ? badgeId.slice("custom:".length) : "");
        const ownsAsset =
          (rawAssetId && customAssetIds.has(rawAssetId)) ||
          (customUrl && customAssetUrls.has(customUrl));
        if (!ownsAsset) {
          return {
            valid: false,
            error: "You can only use custom badge assets that you uploaded.",
          };
        }
      } else if (badgeId && !ownedSet.has(badgeId)) {
        return {
          valid: false,
          error: "You can only assign badges that you own to your profile name.",
        };
      }
    }

    if (node.type === "profile-badge") {
      const badgeId = typeof cfg.badgeId === "string" ? cfg.badgeId.trim() : "";
      const isCustom =
        cfg.badgeSource === "custom" ||
        badgeId.startsWith("custom:") ||
        Boolean(cfg.badgeCustomImageUrl);

      if (isCustom) {
        if (!canUseCustomBadges) {
          return {
            valid: false,
            error: "Custom uploaded badges require Pixel.gg Premium or an authorized staff role.",
          };
        }
        const rawAssetId =
          typeof cfg.badgeCustomAssetId === "string" && cfg.badgeCustomAssetId.trim()
            ? cfg.badgeCustomAssetId.trim()
            : badgeId.startsWith("custom:")
            ? badgeId.slice("custom:".length)
            : "";
        const rawUrl = typeof cfg.badgeCustomImageUrl === "string" ? cfg.badgeCustomImageUrl.trim() : "";
        const ownsAsset =
          (rawAssetId && customAssetIds.has(rawAssetId)) ||
          (rawUrl && customAssetUrls.has(rawUrl));
        if (!ownsAsset) {
          return {
            valid: false,
            error: "You can only use custom badge assets that you uploaded.",
          };
        }
      } else if (badgeId && !ownedSet.has(badgeId)) {
        return {
          valid: false,
          error: "You can only display badges that you own on your profile.",
        };
      }
    }
  }

  return { valid: true };
}
