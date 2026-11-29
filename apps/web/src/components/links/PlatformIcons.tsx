import React from "react";
import type { SimpleIcon } from "simple-icons";
import {
  siApplemusic,
  siBitcoin,
  siBluesky,
  siBuymeacoffee,
  siCashapp,
  siDiscord,
  siEthereum,
  siFacebook,
  siGithub,
  siGitlab,
  siGmail,
  siInstagram,
  siKeybase,
  siKick,
  siKofi,
  siLastdotfm,
  siLitecoin,
  siMonero,
  siNamemc,
  siPatreon,
  siPayhip,
  siPaypal,
  siPinterest,
  siPlaystation,
  siReddit,
  siRiotgames,
  siRoblox,
  siEpicgames,
  siSignal,
  siSnapchat,
  siSolana,
  siSoundcloud,
  siSpotify,
  siSteam,
  siTelegram,
  siThreads,
  siTiktok,
  siTwitch,
  siVenmo,
  siVk,
  siX,
  siXrp,
  siYoutube,
} from "simple-icons";

export interface PlatformDef {
  id: string;
  name: string;
  brandColor: string;
  placeholder: string;
  prefix: string;
  category: "social" | "streaming" | "gaming" | "music" | "payment" | "dev" | "crypto" | "other";
}

/**
 * 45-Platform Catalog mapped 1:1 to guns.lol / Nothing OS reference design
 * Organized in 4 rows of 12, 12, 12, and 9 tiles, plus Custom URL.
 */
export const PLATFORMS: PlatformDef[] = [
  // --- ROW 1 (12 Platforms) ---
  { id: "snapchat", name: "Snapchat", brandColor: "#FFFC00", placeholder: "username", prefix: "https://snapchat.com/add/", category: "social" },
  { id: "youtube", name: "YouTube", brandColor: "#FF0000", placeholder: "@channel", prefix: "https://youtube.com/@", category: "streaming" },
  { id: "discord", name: "Discord", brandColor: "#5865F2", placeholder: "invite_code or username", prefix: "https://discord.gg/", category: "social" },
  { id: "spotify", name: "Spotify", brandColor: "#1DB954", placeholder: "user_or_playlist_url", prefix: "https://open.spotify.com/user/", category: "music" },
  { id: "instagram", name: "Instagram", brandColor: "#E4405F", placeholder: "username", prefix: "https://instagram.com/", category: "social" },
  { id: "x", name: "X", brandColor: "#FFFFFF", placeholder: "handle", prefix: "https://x.com/", category: "social" },
  { id: "tiktok", name: "TikTok", brandColor: "#FFFFFF", placeholder: "@username", prefix: "https://tiktok.com/@", category: "social" },
  { id: "telegram", name: "Telegram", brandColor: "#26A5E4", placeholder: "username", prefix: "https://t.me/", category: "social" },
  { id: "soundcloud", name: "SoundCloud", brandColor: "#FF5500", placeholder: "artist_name", prefix: "https://soundcloud.com/", category: "music" },
  { id: "paypal", name: "PayPal", brandColor: "#0079C1", placeholder: "username", prefix: "https://paypal.me/", category: "payment" },
  { id: "github", name: "GitHub", brandColor: "#FFFFFF", placeholder: "username", prefix: "https://github.com/", category: "dev" },
  { id: "roblox", name: "Roblox", brandColor: "#FFFFFF", placeholder: "userId or username", prefix: "https://roblox.com/users/", category: "gaming" },

  // --- ROW 2 (12 Platforms) ---
  { id: "cashapp", name: "Cash App", brandColor: "#00D632", placeholder: "$cashtag", prefix: "https://cash.app/$", category: "payment" },
  { id: "venmo", name: "Venmo", brandColor: "#008CFF", placeholder: "username", prefix: "https://venmo.com/u/", category: "payment" },
  { id: "playstation", name: "PlayStation", brandColor: "#003791", placeholder: "psn_id", prefix: "https://psnprofiles.com/", category: "gaming" },
  { id: "xbox", name: "Xbox", brandColor: "#107C10", placeholder: "gamertag", prefix: "https://account.xbox.com/profile?gamertag=", category: "gaming" },
  { id: "applemusic", name: "Apple Music", brandColor: "#FA243C", placeholder: "profile_url", prefix: "https://music.apple.com/", category: "music" },
  { id: "gitlab", name: "GitLab", brandColor: "#FC6D26", placeholder: "username", prefix: "https://gitlab.com/", category: "dev" },
  { id: "twitch", name: "Twitch", brandColor: "#9146FF", placeholder: "channel", prefix: "https://twitch.tv/", category: "streaming" },
  { id: "reddit", name: "Reddit", brandColor: "#FF4500", placeholder: "u/username", prefix: "https://reddit.com/user/", category: "social" },
  { id: "vk", name: "VK", brandColor: "#0077FF", placeholder: "id or username", prefix: "https://vk.com/", category: "social" },
  { id: "tellonym", name: "Tellonym", brandColor: "#FF4500", placeholder: "username", prefix: "https://tellonym.me/", category: "social" },
  { id: "bluesky", name: "Bluesky", brandColor: "#1185FE", placeholder: "handle.bsky.social", prefix: "https://bsky.app/profile/", category: "social" },
  { id: "namemc", name: "NameMC", brandColor: "#FFFFFF", placeholder: "username", prefix: "https://namemc.com/profile/", category: "gaming" },

  // --- ROW 3 (12 Platforms) ---
  { id: "keybase", name: "Keybase", brandColor: "#33A0FF", placeholder: "username", prefix: "https://keybase.io/", category: "dev" },
  { id: "linkedin", name: "LinkedIn", brandColor: "#0A66C2", placeholder: "in/username", prefix: "https://linkedin.com/in/", category: "social" },
  { id: "steam", name: "Steam", brandColor: "#FFFFFF", placeholder: "custom_url or id", prefix: "https://steamcommunity.com/id/", category: "gaming" },
  { id: "riotgames", name: "Riot Games", brandColor: "#EB0029", placeholder: "RiotID#TAG", prefix: "https://riotgames.com/", category: "gaming" },
  { id: "epicgames", name: "Epic Games", brandColor: "#FFFFFF", placeholder: "username", prefix: "https://store.epicgames.com/u/", category: "gaming" },
  { id: "kick", name: "Kick", brandColor: "#53FC18", placeholder: "channel", prefix: "https://kick.com/", category: "streaming" },
  { id: "pinterest", name: "Pinterest", brandColor: "#BD081C", placeholder: "username", prefix: "https://pinterest.com/", category: "social" },
  { id: "lastfm", name: "Last.fm", brandColor: "#D51007", placeholder: "username", prefix: "https://last.fm/user/", category: "music" },
  { id: "statsfm", name: "stats.fm", brandColor: "#1DB954", placeholder: "username", prefix: "https://stats.fm/", category: "music" },
  { id: "payhip", name: "Payhip", brandColor: "#4A90E2", placeholder: "username", prefix: "https://payhip.com/", category: "payment" },
  { id: "buymeacoffee", name: "Buy Me a Coffee", brandColor: "#FFDD00", placeholder: "username", prefix: "https://buymeacoffee.com/", category: "payment" },
  { id: "kofi", name: "Ko-fi", brandColor: "#FF5E5B", placeholder: "username", prefix: "https://ko-fi.com/", category: "payment" },
  { id: "facebook", name: "Facebook", brandColor: "#1877F2", placeholder: "username", prefix: "https://facebook.com/", category: "social" },
  { id: "threads", name: "Threads", brandColor: "#FFFFFF", placeholder: "@username", prefix: "https://threads.net/@", category: "social" },

  // --- ROW 4 (9 Platforms) ---
  { id: "patreon", name: "Patreon", brandColor: "#FF424D", placeholder: "creator", prefix: "https://patreon.com/", category: "payment" },
  { id: "signal", name: "Signal", brandColor: "#3A76F0", placeholder: "phone_or_username", prefix: "https://signal.me/#p/", category: "social" },
  { id: "bitcoin", name: "Bitcoin", brandColor: "#F7931A", placeholder: "bitcoin_wallet_address", prefix: "bitcoin:", category: "crypto" },
  { id: "ethereum", name: "Ethereum", brandColor: "#627EEA", placeholder: "0x_wallet_address", prefix: "ethereum:", category: "crypto" },
  { id: "litecoin", name: "Litecoin", brandColor: "#345D9D", placeholder: "L_wallet_address", prefix: "litecoin:", category: "crypto" },
  { id: "solana", name: "Solana", brandColor: "#14F195", placeholder: "sol_wallet_address", prefix: "solana:", category: "crypto" },
  { id: "xrp", name: "XRP", brandColor: "#25A768", placeholder: "ripple_wallet_address", prefix: "ripple:", category: "crypto" },
  { id: "monero", name: "Monero", brandColor: "#FF6600", placeholder: "monero_wallet_address", prefix: "monero:", category: "crypto" },
  { id: "gmail", name: "Gmail", brandColor: "#EA4335", placeholder: "your@gmail.com", prefix: "mailto:", category: "other" },
  { id: "email", name: "Email", brandColor: "#E0E0E0", placeholder: "your@email.com", prefix: "mailto:", category: "other" },

  // --- Custom Universal Link ---
  { id: "globe", name: "Custom URL", brandColor: "#FFFFFF", placeholder: "https://yourwebsite.com", prefix: "https://", category: "other" },
];

export const PLATFORM_IMAGE_MAP: Record<string, string> = {
  // Row 1
  snapchat: "/logos/transparent-png/snapchat.png",
  youtube: "/logos/transparent-png/youtube.png",
  discord: "/logos/transparent-png/discord.png",
  spotify: "/logos/transparent-png/spotify.png",
  instagram: "/logos/transparent-png/instagram.png",
  x: "/logos/transparent-png/x.png",
  twitter: "/logos/transparent-png/x.png",
  tiktok: "/logos/transparent-png/tiktok.png",
  telegram: "/logos/transparent-png/telegram.png",
  soundcloud: "/logos/transparent-png/soundcloud.png",
  paypal: "/logos/transparent-png/paypal.png",
  github: "/logos/transparent-png/github.png",
  roblox: "/logos/transparent-png/roblox.png",

  // Row 2
  cashapp: "/logos/transparent-png/cash-app.png",
  "cash-app": "/logos/transparent-png/cash-app.png",
  venmo: "/logos/transparent-png/venmo.png",
  playstation: "/logos/transparent-png/playstation.png",
  xbox: "/logos/transparent-png/xbox.png",
  applemusic: "/logos/transparent-png/apple-music.png",
  "apple-music": "/logos/transparent-png/apple-music.png",
  gitlab: "/logos/transparent-png/gitlab.png",
  twitch: "/logos/transparent-png/twitch.png",
  reddit: "/logos/transparent-png/reddit.png",
  vk: "/logos/transparent-png/vk.png",
  tellonym: "/logos/transparent-png/tellonym.png",
  bluesky: "/logos/transparent-png/bluesky.png",
  namemc: "/logos/transparent-png/unknown-dark-n-mark.png",
  "unknown-dark-n-mark": "/logos/transparent-png/unknown-dark-n-mark.png",

  // Row 3
  keybase: "/logos/transparent-png/keybase.png",
  linkedin: "/logos/transparent-png/linkedin.png",
  steam: "/logos/transparent-png/steam.png",
  kick: "/logos/transparent-png/kick.png",
  pinterest: "/logos/transparent-png/pinterest.png",
  lastfm: "/logos/transparent-png/lastfm.png",
  statsfm: "/logos/transparent-png/stats-fm.png",
  "stats-fm": "/logos/transparent-png/stats-fm.png",
  payhip: "/logos/transparent-png/payhip.png",
  buymeacoffee: "/logos/transparent-png/buy-me-a-coffee.png",
  "buy-me-a-coffee": "/logos/transparent-png/buy-me-a-coffee.png",
  kofi: "/logos/transparent-png/ko-fi.png",
  "ko-fi": "/logos/transparent-png/ko-fi.png",
  facebook: "/logos/transparent-png/facebook.png",
  threads: "/logos/transparent-png/threads.png",

  // Row 4
  patreon: "/logos/transparent-png/patreon.png",
  signal: "/logos/transparent-png/signal.png",
  bitcoin: "/logos/transparent-png/bitcoin.png",
  btc: "/logos/transparent-png/bitcoin.png",
  ethereum: "/logos/transparent-png/ethereum.png",
  eth: "/logos/transparent-png/ethereum.png",
  litecoin: "/logos/transparent-png/litecoin.png",
  ltc: "/logos/transparent-png/litecoin.png",
  solana: "/logos/transparent-png/solana.png",
  sol: "/logos/transparent-png/solana.png",
  xrp: "/logos/transparent-png/xrp.png",
  monero: "/logos/transparent-png/monero.png",
  xmr: "/logos/transparent-png/monero.png",
  email: "/logos/transparent-png/email.png",
  mail: "/logos/transparent-png/email.png",
};

export const PLATFORM_TILE_MAP: Record<string, string> = {
  snapchat: "/logos/tiles/snapchat.png",
  youtube: "/logos/tiles/youtube.png",
  discord: "/logos/tiles/discord.png",
  spotify: "/logos/tiles/spotify.png",
  instagram: "/logos/tiles/instagram.png",
  x: "/logos/tiles/x.png",
  twitter: "/logos/tiles/x.png",
  tiktok: "/logos/tiles/tiktok.png",
  telegram: "/logos/tiles/telegram.png",
  soundcloud: "/logos/tiles/soundcloud.png",
  paypal: "/logos/tiles/paypal.png",
  github: "/logos/tiles/github.png",
  roblox: "/logos/tiles/roblox.png",
  cashapp: "/logos/tiles/cashapp.png",
  "cash-app": "/logos/tiles/cashapp.png",
  venmo: "/logos/tiles/venmo.png",
  playstation: "/logos/tiles/playstation.png",
  xbox: "/logos/tiles/xbox.png",
  applemusic: "/logos/tiles/applemusic.png",
  "apple-music": "/logos/tiles/applemusic.png",
  gitlab: "/logos/tiles/gitlab.png",
  twitch: "/logos/tiles/twitch.png",
  reddit: "/logos/tiles/reddit.png",
  vk: "/logos/tiles/vk.png",
  tellonym: "/logos/tiles/tellonym.png",
  bluesky: "/logos/tiles/bluesky.png",
  namemc: "/logos/tiles/namemc.png",
  "unknown-dark-n-mark": "/logos/tiles/namemc.png",
  keybase: "/logos/tiles/keybase.png",
  linkedin: "/logos/tiles/linkedin.png",
  steam: "/logos/tiles/steam.png",
  kick: "/logos/tiles/kick.png",
  pinterest: "/logos/tiles/pinterest.png",
  lastfm: "/logos/tiles/lastfm.png",
  statsfm: "/logos/tiles/statsfm.png",
  "stats-fm": "/logos/tiles/statsfm.png",
  payhip: "/logos/tiles/payhip.png",
  buymeacoffee: "/logos/tiles/buymeacoffee.png",
  "buy-me-a-coffee": "/logos/tiles/buymeacoffee.png",
  kofi: "/logos/tiles/kofi.png",
  "ko-fi": "/logos/tiles/kofi.png",
  facebook: "/logos/tiles/facebook.png",
  threads: "/logos/tiles/threads.png",
  patreon: "/logos/tiles/patreon.png",
  signal: "/logos/tiles/signal.png",
  bitcoin: "/logos/tiles/bitcoin.png",
  btc: "/logos/tiles/bitcoin.png",
  ethereum: "/logos/tiles/ethereum.png",
  eth: "/logos/tiles/ethereum.png",
  litecoin: "/logos/tiles/litecoin.png",
  ltc: "/logos/tiles/litecoin.png",
  solana: "/logos/tiles/solana.png",
  sol: "/logos/tiles/solana.png",
  xrp: "/logos/tiles/xrp.png",
  monero: "/logos/tiles/monero.png",
  xmr: "/logos/tiles/monero.png",
  email: "/logos/tiles/email.png",
  mail: "/logos/tiles/email.png",
};

export function formatPlatformUrl(platform: PlatformDef, input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return "";
  if (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("mailto:") ||
    trimmed.startsWith("bitcoin:") ||
    trimmed.startsWith("ethereum:") ||
    trimmed.startsWith("litecoin:") ||
    trimmed.startsWith("solana:") ||
    trimmed.startsWith("ripple:") ||
    trimmed.startsWith("monero:")
  ) {
    return trimmed;
  }
  let cleanInput = trimmed;
  if (platform.prefix.includes("@") && cleanInput.startsWith("@")) {
    cleanInput = cleanInput.slice(1);
  }
  if (platform.prefix.includes("$") && cleanInput.startsWith("$")) {
    cleanInput = cleanInput.slice(1);
  }
  return `${platform.prefix}${cleanInput}`;
}

export const SIMPLE_ICON_MAP: Record<string, SimpleIcon> = {
  snapchat: siSnapchat,
  youtube: siYoutube,
  discord: siDiscord,
  spotify: siSpotify,
  instagram: siInstagram,
  x: siX,
  twitter: siX,
  tiktok: siTiktok,
  telegram: siTelegram,
  soundcloud: siSoundcloud,
  paypal: siPaypal,
  github: siGithub,
  roblox: siRoblox,
  cashapp: siCashapp,
  "cash-app": siCashapp,
  venmo: siVenmo,
  playstation: siPlaystation,
  riotgames: siRiotgames,
  "riot-games": siRiotgames,
  epicgames: siEpicgames,
  "epic-games": siEpicgames,
  applemusic: siApplemusic,
  "apple-music": siApplemusic,
  gitlab: siGitlab,
  twitch: siTwitch,
  reddit: siReddit,
  vk: siVk,
  bluesky: siBluesky,
  namemc: siNamemc,
  "unknown-dark-n-mark": siNamemc,
  keybase: siKeybase,
  steam: siSteam,
  kick: siKick,
  pinterest: siPinterest,
  lastfm: siLastdotfm,
  payhip: siPayhip,
  buymeacoffee: siBuymeacoffee,
  "buy-me-a-coffee": siBuymeacoffee,
  kofi: siKofi,
  "ko-fi": siKofi,
  facebook: siFacebook,
  threads: siThreads,
  patreon: siPatreon,
  signal: siSignal,
  bitcoin: siBitcoin,
  btc: siBitcoin,
  ethereum: siEthereum,
  eth: siEthereum,
  litecoin: siLitecoin,
  ltc: siLitecoin,
  solana: siSolana,
  sol: siSolana,
  xrp: siXrp,
  monero: siMonero,
  xmr: siMonero,
  gmail: siGmail,
};

/**
 * Ensures dark Simple Icons brand hexes (e.g. X, GitHub, Roblox, Steam, Threads, Patreon, NameMC)
 * remain clearly visible against Pixel.gg's dark UI surfaces.
 */
export function resolvePlatformBrandColor(id: string, explicitColor?: string): string {
  if (explicitColor) return explicitColor;
  const normId = (id || "globe").toLowerCase().trim();
  const def = PLATFORMS.find((p) => p.id === normId);
  if (def?.brandColor) return def.brandColor;
  const si = SIMPLE_ICON_MAP[normId];
  if (si) {
    const hex = `#${si.hex}`.toUpperCase();
    if (hex === "#000000" || hex === "#181717" || hex === "#12161A" || hex === "#3C3C3D") {
      return "#FFFFFF";
    }
    return hex;
  }
  return "#FFFFFF";
}

export function PlatformIcon({
  id,
  className = "w-6 h-6",
  size,
  color,
  variant = "transparent",
  alt,
}: {
  id: string;
  className?: string;
  size?: number;
  color?: string;
  variant?: "transparent" | "tile";
  alt?: string;
}) {
  const normId = (id || "globe").toLowerCase().trim();
  const sizeStyle = size ? { width: `${size}px`, height: `${size}px` } : undefined;

  // If passed a direct image URL or path
  if (normId.startsWith("http://") || normId.startsWith("https://") || normId.startsWith("/")) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src={normId}
        alt={alt || "icon"}
        style={sizeStyle}
        className={`${className} object-contain inline-block shrink-0 select-none pointer-events-none`}
        loading="eager"
      />
    );
  }

  // Official Simple Icons SVG vector rendering (primary source)
  const simpleIcon = variant === "transparent" ? SIMPLE_ICON_MAP[normId] : undefined;
  if (simpleIcon) {
    const resolvedFill = resolvePlatformBrandColor(normId, color);
    return (
      <svg
        role="img"
        aria-label={alt || simpleIcon.title}
        viewBox="0 0 24 24"
        fill={resolvedFill}
        style={sizeStyle}
        className={`${className} inline-block shrink-0 select-none pointer-events-none transition-transform`}
      >
        <path d={simpleIcon.path} />
      </svg>
    );
  }

  // Crisp inline SVG vectors for Xbox & LinkedIn (removed from simple-icons v16 due to Microsoft takedown)
  if (variant === "transparent" && normId === "xbox") {
    return (
      <svg
        role="img"
        aria-label={alt || "Xbox"}
        viewBox="0 0 24 24"
        fill={color || "#107C10"}
        style={sizeStyle}
        className={`${className} inline-block shrink-0 select-none pointer-events-none transition-transform`}
      >
        <path d="M4.102 21.033A11.947 11.947 0 0 0 12 24a11.96 11.96 0 0 0 7.902-2.967c1.877-1.912-4.316-8.709-7.902-11.417-3.582 2.708-9.779 9.505-7.898 11.417zm11.16-14.406c2.5 2.961 7.484 10.313 6.076 12.912A11.942 11.942 0 0 0 24 12.004a11.95 11.95 0 0 0-3.57-8.536s-.027-.022-.082-.042a.114.114 0 0 0-.072-.018c-.75.024-2.806.742-5.014 3.219zm-6.524 0C6.53 4.15 4.474 3.432 3.724 3.408a.114.114 0 0 0-.072.018c-.055.02-.082.042-.082.042A11.95 11.95 0 0 0 0 12.004a11.942 11.942 0 0 0 2.662 7.535c-1.408-2.599 3.576-9.951 6.076-12.912zM12 3.735S9.751 1.995 7.828 1.5c-.205-.053-.444-.08-.652-.014-.094.03-.182.084-.275.14A11.957 11.957 0 0 1 12 0c1.89 0 3.675.437 5.264 1.215-.093-.056-.18-.11-.275-.14-.208-.066-.447-.039-.652.014C14.414 1.995 12 3.735 12 3.735z" />
      </svg>
    );
  }
  if (variant === "transparent" && normId === "linkedin") {
    return (
      <svg
        role="img"
        aria-label={alt || "LinkedIn"}
        viewBox="0 0 24 24"
        fill={color || "#0A66C2"}
        style={sizeStyle}
        className={`${className} inline-block shrink-0 select-none pointer-events-none transition-transform`}
      >
        <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 0 1-2.063-2.065 2.064 2.064 0 1 1 2.063 2.065zm1.782 13.019H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
      </svg>
    );
  }

  // Verified local project asset fallback for platforms absent from simple-icons (e.g. xbox, linkedin, lastfm, statsfm, tellonym) or tile variant
  const imageSrc =
    variant === "tile"
      ? PLATFORM_TILE_MAP[normId] || PLATFORM_IMAGE_MAP[normId]
      : PLATFORM_IMAGE_MAP[normId];

  if (imageSrc) {
    return (
      /* eslint-disable-next-line @next/next/no-img-element */
      <img
        src={imageSrc}
        alt={alt || id}
        style={sizeStyle}
        className={`${className} object-contain inline-block shrink-0 select-none pointer-events-none transition-transform`}
        loading="eager"
      />
    );
  }

  // Fallback inline vector rendering for Email and Custom URL (Globe)
  switch (normId) {
    case "email":
    case "mail":
      return (
        <svg
          role="img"
          aria-label={alt || "Email"}
          style={sizeStyle}
          className={`${className} inline-block shrink-0 select-none pointer-events-none`}
          viewBox="0 0 24 24"
          fill="none"
          stroke={color || "#E0E0E0"}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <rect width="20" height="16" x="2" y="4" rx="2" />
          <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
        </svg>
      );
    default:
      return (
        <svg
          role="img"
          aria-label={alt || "Website"}
          style={sizeStyle}
          className={`${className} inline-block shrink-0 select-none pointer-events-none`}
          viewBox="0 0 24 24"
          fill="none"
          stroke={color || "#FFFFFF"}
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <circle cx="12" cy="12" r="10" />
          <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
          <path d="M2 12h20" />
        </svg>
      );
  }
}
