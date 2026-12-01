"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Activity,
  Award,
  BadgeCheck,
  Clock,
  Code2,
  Crown,
  ExternalLink,
  Eye,
  Flame,
  Gamepad2,
  Heart,
  Image as ImageIcon,
  Music,
  Pause,
  Play,
  Plus,
  Shield,
  Sparkles,
  Star,
  Volume2,
  VolumeX,
} from "lucide-react";
import { PlatformIcon } from "@/components/links/PlatformIcons";
import { resolvePlatformDef } from "@/components/studio/socialsEngine";
import { formatBannerUrl } from "@/lib/api";
import { AnimatedHeart } from "@/components/nothing/AnimatedHeart";
import { UnifiedBadge } from "./UnifiedBadgeRenderer";
import {
  createDefaultButtonBadgeConfig,
  normalizeLegacyBadgeItemConfig,
  normalizeNameBadgeConfig,
  normalizeProfileBadgeNodeConfig,
  normalizeSocialBadgeConfig,
} from "./unifiedBadge";
import {
  BuilderCanvasSettings,
  BuilderComponentConfig,
  BuilderDeviceMode,
  BuilderGradientLayer,
  BuilderNode,
  ProfileBadgeItem,
  ProfileBuilderDocument,
} from "./profileBuilderTypes";
import {
  MAX_NESTING_DEPTH,
  hexToRgbaSafe,
  isContainerType,
  sanitizeExternalUrl,
} from "./componentRegistry";
import { compileGradientLayersCss, compileTextGradientStyle } from "./gradientUtils";
import { findBadgeMeta, renderBadgeGlyph } from "./badgeCatalog";
import { formatCompactViews } from "@/lib/numberFormat";
import { resolveUniversalRpcViewModel } from "./rpcPresenceModel";

export interface ProfileLiveActivityData {
  discordId?: string | null;
  username?: string | null;
  displayName?: string | null;
  bio?: string | null;
  avatarUrl?: string | null;
  bannerUrl?: string | null;
  musicUrl?: string | null;
  musicTitle?: string | null;
  musicArtist?: string | null;
  views?: number;
  liveViewerCount?: number;
  accountStatus?: "online" | "idle" | "dnd" | "offline" | null;
  discordPresence?: {
    hasActivity?: boolean;
    status?: string | null;
    activitySource?: string | null;
    rpcPriority?: string | null;
    type?: number | string | null;
    activityType?: number | string | null;
    streamUrl?: string | null;
    appName?: string | null;
    name?: string | null;
    details?: string | null;
    state?: string | null;
    largeImage?: string | null;
    smallImage?: string | null;
    timestamps?: {
      start?: number | null;
      end?: number | null;
    } | null;
    startTimestamp?: string | number | null;
    endTimestamp?: string | number | null;
    party?: {
      size: [number, number];
    } | null;
    partySize?: number | null;
    partyMax?: number | null;
    buttons?: Array<{ label: string; url: string }> | null;
    streaks?: Array<Record<string, unknown>> | null;
    statistics?: Array<Record<string, unknown>> | null;
    statusLabels?: Array<Record<string, unknown>> | null;
  } | null;
}

interface ProfileBuilderRendererProps {
  document: ProfileBuilderDocument;
  deviceMode: BuilderDeviceMode;
  isInteractive?: boolean;
  isOwner?: boolean;
  liveData?: ProfileLiveActivityData;
  likeState?: {
    count: number;
    liked: boolean;
    isLiking?: boolean;
    onToggle?: () => void;
  };
  initialVideoMuted?: boolean;
  videoPlaybackEnabled?: boolean;
  selectedId?: string | null;
  onSelectNode?: (nodeId: string | null) => void;
  onQuickAddGalleryImage?: (galleryId: string) => void;
  canvasOverlaySlot?: React.ReactNode;
  renderInteractiveChrome?: (
    node: BuilderNode,
    childrenRendered: React.ReactNode
  ) => React.ReactNode;
  children?: React.ReactNode;
}

function getBadgeIcon(icon: ProfileBadgeItem["icon"], size = 11) {
  switch (icon) {
    case "crown":
      return <Crown size={size} />;
    case "premium":
      return <Sparkles size={size} />;
    case "dev":
      return <Code2 size={size} />;
    case "verified":
      return <BadgeCheck size={size} />;
    case "shield":
      return <Shield size={size} />;
    case "flame":
      return <Flame size={size} />;
    default:
      return <Star size={size} />;
  }
}

export function resolveEffectiveBackground(
  canvas: BuilderCanvasSettings,
  nodes: BuilderNode[]
): {
  visible: boolean;
  type: "solid" | "gradient" | "image" | "gif" | "video";
  color: string;
  gradientTo: string;
  gradientAngle: number;
  gradients?: BuilderGradientLayer[];
  imageUrl: string;
  videoUrl: string;
  position: string;
  size: "cover" | "contain" | "auto";
  opacity: number;
  blur: number;
  overlayOpacity: number;
  overlayColor: string;
} {
  const sanitizeVideoRef = (raw: unknown): string => {
    if (typeof raw !== "string") return "";
    const trimmed = raw.trim();
    if (!trimmed || /^\d+$/.test(trimmed)) return "";
    return trimmed;
  };

  const bgNode = nodes.find((n) => n.parentId === null && n.type === "background");
  if (bgNode) {
    return {
      visible: bgNode.visible,
      type: (bgNode.config.bgType as BuilderComponentConfig["bgType"]) || canvas.backgroundType,
      color: bgNode.config.bgColor || canvas.backgroundColor,
      gradientTo: bgNode.config.bgGradientTo || canvas.backgroundGradientTo,
      gradientAngle: bgNode.config.bgGradientAngle ?? canvas.backgroundGradientAngle,
      gradients: bgNode.config.bgGradients || canvas.backgroundGradients,
      imageUrl:
        bgNode.config.bgImageUrl !== undefined
          ? bgNode.config.bgImageUrl
          : canvas.backgroundImage,
      videoUrl: sanitizeVideoRef(
        bgNode.config.bgVideoUrl !== undefined
          ? bgNode.config.bgVideoUrl
          : canvas.backgroundVideo
      ),
      position: bgNode.config.bgPosition || canvas.backgroundPosition || "center center",
      size: bgNode.config.bgSize || canvas.backgroundSize || "cover",
      opacity: bgNode.style.opacity ?? canvas.backgroundOpacity ?? 1,
      blur: bgNode.style.blur ?? canvas.backgroundBlur ?? 0,
      overlayOpacity: bgNode.config.bgOverlayOpacity ?? canvas.overlayOpacity ?? 0.35,
      overlayColor: canvas.overlayColor || "#000000",
    };
  }
  return {
    visible: true,
    type: canvas.backgroundType,
    color: canvas.backgroundColor,
    gradientTo: canvas.backgroundGradientTo,
    gradientAngle: canvas.backgroundGradientAngle,
    gradients: canvas.backgroundGradients,
    imageUrl: canvas.backgroundImage,
    videoUrl: sanitizeVideoRef(canvas.backgroundVideo),
    position: canvas.backgroundPosition || "center center",
    size: canvas.backgroundSize || "cover",
    opacity: canvas.backgroundOpacity ?? 1,
    blur: canvas.backgroundBlur ?? 0,
    overlayOpacity: canvas.overlayOpacity ?? 0.35,
    overlayColor: canvas.overlayColor || "#000000",
  };
}

export const ProfileBuilderRenderer: React.FC<ProfileBuilderRendererProps> = ({
  document,
  deviceMode,
  isInteractive = false,
  isOwner = false,
  liveData,
  likeState,
  initialVideoMuted = false,
  videoPlaybackEnabled = true,
  onSelectNode,
  onQuickAddGalleryImage,
  canvasOverlaySlot,
  renderInteractiveChrome,
  children,
}) => {
  const { canvas, nodes } = document;
  const bg = resolveEffectiveBackground(canvas, nodes);
  const publicStageHostRef = useRef<HTMLDivElement>(null);
  const bgVideoRef = useRef<HTMLVideoElement>(null);
  const [videoMuted, setVideoMuted] = useState<boolean>(initialVideoMuted);
  const [rpcNowMs, setRpcNowMs] = useState<number>(() => Date.now());
  const [liveViews, setLiveViews] = useState<number>(liveData?.views ?? 0);
  const [measuredHostSize, setMeasuredHostSize] = useState<{ width: number; height: number }>({
    width: 1280,
    height: 720,
  });

  useEffect(() => {
    setLiveViews(liveData?.views ?? 0);
  }, [liveData?.views]);

  useEffect(() => {
    if (isInteractive || typeof window === "undefined") return;
    const onViewsUpdated = (e: Event) => {
      const detail = (e as CustomEvent<{ views?: number }>).detail;
      if (detail && typeof detail.views === "number") {
        setLiveViews(detail.views);
      }
    };
    window.addEventListener("pixel:profile-views-updated", onViewsUpdated);
    return () => window.removeEventListener("pixel:profile-views-updated", onViewsUpdated);
  }, [isInteractive]);

  const rpcStartRaw =
    liveData?.discordPresence?.timestamps?.start ?? liveData?.discordPresence?.startTimestamp ?? null;
  const rpcEndRaw =
    liveData?.discordPresence?.timestamps?.end ?? liveData?.discordPresence?.endTimestamp ?? null;

  useEffect(() => {
    if (!rpcStartRaw && !rpcEndRaw) return;
    setRpcNowMs(Date.now());
    const tick = setInterval(() => {
      setRpcNowMs(Date.now());
    }, 1000);
    return () => clearInterval(tick);
  }, [rpcStartRaw, rpcEndRaw]);

  useEffect(() => {
    setVideoMuted(initialVideoMuted);
    const v = bgVideoRef.current;
    if (!v || isInteractive) return;

    v.muted = initialVideoMuted;

    if (!videoPlaybackEnabled) {
      if (!v.paused) v.pause();
      return;
    }

    if (initialVideoMuted) {
      v.play().catch(() => {});
      return;
    }

    let unlockListener: (() => void) | null = null;
    v.play().catch(() => {
      // Browser blocked unmuted autoplay before user gesture: keep playing muted and unlock on first interaction
      v.muted = true;
      setVideoMuted(true);
      v.play().catch(() => {});

      unlockListener = () => {
        if (!bgVideoRef.current) return;
        bgVideoRef.current.muted = false;
        setVideoMuted(false);
        bgVideoRef.current.play().catch(() => {});
        if (unlockListener) {
          window.removeEventListener("pointerdown", unlockListener);
          window.removeEventListener("keydown", unlockListener);
          unlockListener = null;
        }
      };
      window.addEventListener("pointerdown", unlockListener, { once: true });
      window.addEventListener("keydown", unlockListener, { once: true });
    });

    return () => {
      if (unlockListener) {
        window.removeEventListener("pointerdown", unlockListener);
        window.removeEventListener("keydown", unlockListener);
      }
    };
  }, [initialVideoMuted, isInteractive, videoPlaybackEnabled]);

  useEffect(() => {
    if (isInteractive) return;
    const el = publicStageHostRef.current;
    if (!el) return;
    const updateSize = () => {
      const nextW = el.clientWidth || window.innerWidth;
      const nextH = el.clientHeight > 0 ? el.clientHeight : window.innerHeight;
      if (nextW > 0 && nextH > 0) {
        setMeasuredHostSize((prev) =>
          prev.width === nextW && prev.height === nextH ? prev : { width: nextW, height: nextH }
        );
      }
    };
    updateSize();
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(updateSize);
      ro.observe(el);
    }
    window.addEventListener("resize", updateSize);
    return () => {
      window.removeEventListener("resize", updateSize);
      ro?.disconnect();
    };
  }, [isInteractive, deviceMode]);

  const viewportWidth =
    deviceMode === "mobile"
      ? Math.min(390, canvas.width)
      : deviceMode === "tablet"
        ? Math.min(768, canvas.width)
        : canvas.width;

  const viewportHeight =
    deviceMode === "mobile"
      ? Math.max(canvas.height, 740)
      : deviceMode === "tablet"
        ? Math.max(canvas.height, 680)
        : canvas.height;

  const renderNodeInner = (
    node: BuilderNode,
    depth: number,
    ancestors: Set<string>
  ): React.ReactNode => {
    if (!node.visible) return null;
    if (node.responsive?.hiddenOn?.includes(deviceMode)) return null;

    if (depth > MAX_NESTING_DEPTH) {
      return (
        <div className="w-full h-full border border-dashed border-amber-500/60 bg-amber-950/30 rounded-lg flex items-center justify-center p-2 text-[10px] font-mono text-amber-300 text-center">
          Nesting depth limit ({MAX_NESTING_DEPTH}) reached
        </div>
      );
    }

    if (isContainerType(node.type)) {
      const nextAncestors = new Set(ancestors);
      nextAncestors.add(node.id);
      const childrenNodes = nodes
        .filter((n) => n.parentId === node.id && n.visible && !nextAncestors.has(n.id))
        .filter((n) => !n.responsive?.hiddenOn?.includes(deviceMode))
        .sort((a, b) => a.zIndex - b.zIndex);

      const layoutMode = node.style.layoutMode || "absolute";
      const padding =
        deviceMode === "mobile" && node.responsive.paddingOverride?.mobile !== undefined
          ? node.responsive.paddingOverride.mobile
          : deviceMode === "tablet" && node.responsive.paddingOverride?.tablet !== undefined
            ? node.responsive.paddingOverride.tablet
            : node.style.padding ?? 0;

      const isGallery = node.type === "image-gallery";
      const galleryCols = isGallery
        ? deviceMode === "mobile"
          ? node.responsive.galleryColumns?.mobile ?? Math.min(2, node.config.galleryColumns ?? 3)
          : deviceMode === "tablet"
            ? node.responsive.galleryColumns?.tablet ?? Math.min(2, node.config.galleryColumns ?? 3)
            : node.responsive.galleryColumns?.desktop ?? node.config.galleryColumns ?? 3
        : 1;

      const surfaceOpacity = Math.max(0, Math.min(1, node.style.backgroundOpacity ?? 0.92));
      const isMediaBg =
        (node.style.backgroundType === "image" && Boolean(node.style.backgroundImage)) ||
        (node.style.backgroundType === "video" && Boolean(node.style.backgroundVideo));

      const gradientBgImage =
        node.style.backgroundType === "gradient"
          ? compileGradientLayersCss(
              node.style.backgroundGradients,
              {
                colorA: node.style.backgroundColor || "#0d0d12",
                colorB: node.style.backgroundGradientTo || "#1a1a28",
                angle: node.style.backgroundGradientAngle ?? 135,
                opacity: surfaceOpacity,
              },
              surfaceOpacity
            )
          : undefined;
      const bgFill = isMediaBg
        ? "transparent"
        : node.style.backgroundType === "gradient"
          ? gradientBgImage || "transparent"
          : node.style.backgroundType === "transparent"
            ? "transparent"
            : hexToRgbaSafe(
                node.style.backgroundColor || "#0d0d11",
                surfaceOpacity
              );

      const boxShadow =
        node.style.shadowBlur && node.style.shadowBlur > 0
          ? `${node.style.shadowOffsetX ?? 0}px ${node.style.shadowOffsetY ?? 12}px ${node.style.shadowBlur}px ${node.style.shadowColor || "rgba(0,0,0,0.6)"}`
          : undefined;

      const renderedChildren = childrenNodes.map((child) => {
        const rendered = renderNodeInner(child, depth + 1, nextAncestors);
        if (renderInteractiveChrome) {
          return (
            <React.Fragment key={child.id}>
              {renderInteractiveChrome(child, rendered)}
            </React.Fragment>
          );
        }

        // Public / Static nested node positioning
        const childStyle: React.CSSProperties =
          layoutMode === "absolute" && !isGallery
            ? {
                position: "absolute",
                left: `${child.x}px`,
                top: `${child.y}px`,
                width: `${child.width}px`,
                height: `${child.height}px`,
                zIndex: child.zIndex,
                opacity: child.style.opacity ?? 1,
                transform: child.rotation ? `rotate(${child.rotation}deg)` : undefined,
                transformOrigin: "center center",
              }
            : {
                position: "relative",
                width: isGallery ? "100%" : `${child.width}px`,
                height: `${child.height}px`,
                zIndex: child.zIndex,
                opacity: child.style.opacity ?? 1,
                transform: child.rotation ? `rotate(${child.rotation}deg)` : undefined,
                transformOrigin: "center center",
              };

        return (
          <div key={child.id} style={childStyle}>
            {rendered}
          </div>
        );
      });

      const containerBgVideo =
        node.style.backgroundType === "video" &&
        typeof node.style.backgroundVideo === "string" &&
        node.style.backgroundVideo.trim() &&
        !/^\d+$/.test(node.style.backgroundVideo.trim())
          ? node.style.backgroundVideo.trim()
          : "";

      const containerBgImage =
        node.style.backgroundType === "image" &&
        typeof node.style.backgroundImage === "string" &&
        node.style.backgroundImage.trim()
          ? node.style.backgroundImage.trim()
          : "";

      const manualBlur = Math.max(0, node.style.blur ?? 0);
      const mediaOpacity = 0.12 + 0.88 * surfaceOpacity;
      const mediaBlur = Math.max(manualBlur, Math.round((1 - surfaceOpacity) * 28 * 10) / 10);
      const surfaceGlassBlur =
        !isMediaBg &&
        (node.style.backgroundType === "solid" ||
          node.style.backgroundType === "gradient" ||
          !node.style.backgroundType)
          ? Math.max(manualBlur, Math.round((1 - surfaceOpacity) * 20))
          : manualBlur;

      const renderContainerVideoBg = () => {
        if (containerBgVideo) {
          return (
            <div
              className="absolute inset-0 overflow-hidden pointer-events-none select-none z-0"
              data-testid={`container-bg-media-layer-${node.id}`}
            >
              <video
                key={containerBgVideo}
                src={containerBgVideo}
                autoPlay
                loop
                muted={node.style.backgroundVideoMuted !== false}
                playsInline
                data-testid={`container-bg-video-${node.id}`}
                className="w-full h-full object-cover pointer-events-none select-none"
                style={{
                  opacity: mediaOpacity,
                  filter: mediaBlur > 0 ? `blur(${mediaBlur}px)` : undefined,
                  transform: mediaBlur > 0 ? "scale(1.06)" : undefined,
                }}
              />
            </div>
          );
        }
        if (containerBgImage) {
          return (
            <div
              className="absolute inset-0 overflow-hidden pointer-events-none select-none z-0"
              data-testid={`container-bg-media-layer-${node.id}`}
            >
              <img
                src={containerBgImage}
                alt=""
                draggable={false}
                data-testid={`container-bg-image-${node.id}`}
                className="w-full h-full pointer-events-none select-none"
                style={{
                  objectFit:
                    node.style.backgroundSize === "contain"
                      ? "contain"
                      : node.style.backgroundSize === "auto"
                        ? "none"
                        : "cover",
                  objectPosition: node.style.backgroundPosition || "center",
                  opacity: mediaOpacity,
                  filter: mediaBlur > 0 ? `blur(${mediaBlur}px)` : undefined,
                  transform: mediaBlur > 0 ? "scale(1.06)" : undefined,
                }}
              />
            </div>
          );
        }
        return null;
      };

      const containerSurfaceStyle: React.CSSProperties = {
        background: bgFill,
        borderWidth: `${node.style.borderWidth ?? 1}px`,
        borderStyle: node.style.borderStyle || "solid",
        borderColor: node.style.borderColor || "#282830",
        borderRadius: `${node.style.borderRadius ?? 16}px`,
        backdropFilter: surfaceGlassBlur > 0 ? `blur(${surfaceGlassBlur}px)` : undefined,
        boxShadow,
        overflow: node.style.overflow || "hidden",
        padding: `${padding}px`,
      };

      if (isGallery && layoutMode === "absolute" && !isInteractive) {
        return (
          <div
            className="w-full h-full relative"
            style={{
              ...containerSurfaceStyle,
              display: "grid",
              gridTemplateColumns: `repeat(${Math.max(1, galleryCols)}, minmax(0, 1fr))`,
              gap: `${node.config.gallerySpacing ?? 8}px`,
              alignItems: "stretch",
            }}
          >
            {renderContainerVideoBg()}
            {childrenNodes.length === 0 ? (
              <div className="col-span-full flex flex-col items-center justify-center text-neutral-500 text-[11px] font-mono border border-dashed border-[#272730] rounded-lg p-3">
                <ImageIcon size={16} className="mb-1 opacity-60" />
                <span>Empty Image Gallery</span>
              </div>
            ) : (
              renderedChildren
            )}
          </div>
        );
      }

      if (layoutMode !== "absolute" && !isInteractive) {
        const isGrid = layoutMode === "grid";
        const isRow = layoutMode === "flex-row" && !(deviceMode === "mobile" && node.responsive.mobileStack);
        return (
          <div
            className="w-full h-full relative"
            style={{
              ...containerSurfaceStyle,
              display: isGrid ? "grid" : "flex",
              flexDirection: isGrid ? undefined : isRow ? "row" : "column",
              gridTemplateColumns: isGrid
                ? `repeat(${Math.max(1, galleryCols || 2)}, minmax(0, 1fr))`
                : undefined,
              gap: `${node.style.gap ?? 12}px`,
              alignItems:
                node.style.alignItems === "center"
                  ? "center"
                  : node.style.alignItems === "end"
                    ? "flex-end"
                    : node.style.alignItems === "stretch"
                      ? "stretch"
                      : "flex-start",
              justifyContent:
                node.style.justifyContent === "center"
                  ? "center"
                  : node.style.justifyContent === "end"
                    ? "flex-end"
                    : node.style.justifyContent === "between"
                      ? "space-between"
                      : "flex-start",
              flexWrap: isRow ? "wrap" : undefined,
            }}
          >
            {renderContainerVideoBg()}
            {renderedChildren}
          </div>
        );
      }

      return (
        <div
          className="w-full h-full relative"
          style={containerSurfaceStyle}
          onScroll={(e) => {
            if (layoutMode === "absolute") {
              if (e.currentTarget.scrollTop !== 0) e.currentTarget.scrollTop = 0;
              if (e.currentTarget.scrollLeft !== 0) e.currentTarget.scrollLeft = 0;
            }
          }}
          data-testid={`builder-container-${node.id}`}
          data-rpc-embed={
            node.type === "custom-rpc" || node.type === "custom-rpc-embed" ? "true" : undefined
          }
        >
          {renderContainerVideoBg()}
          {childrenNodes.length === 0 && (
            <div className="w-full h-full flex flex-col items-center justify-center text-center p-3 pointer-events-none select-none">
              <span className="text-[11px] font-mono uppercase tracking-wider text-neutral-300 font-bold">
                {node.name}
              </span>
              <span className="text-[10px] font-mono text-neutral-500 mt-0.5">
                {isGallery
                  ? "Add images to populate gallery"
                  : "Drop components here or click + Add Element"}
              </span>
            </div>
          )}

          {renderedChildren}

          {isInteractive &&
            isGallery &&
            childrenNodes.length < (node.config.galleryMaxImages ?? 9) &&
            onQuickAddGalleryImage && (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  onQuickAddGalleryImage(node.id);
                }}
                className="absolute right-2 bottom-2 w-7 h-7 rounded-lg bg-[#141418]/90 hover:bg-[#1e1e26] border border-white/15 text-white flex items-center justify-center shadow-lg transition-colors cursor-pointer z-30"
                title="Add gallery image"
                data-testid={`gallery-quick-add-${node.id}`}
              >
                <Plus size={13} />
              </button>
            )}
        </div>
      );
    }

    // LEAF COMPONENT RENDERERS
    const renderLeafContent = (): React.ReactNode => {
    switch (node.type) {
      case "banner-image":
      case "image": {
        const isBannerPlaceholder =
          node.type === "banner-image" &&
          (!node.config.src ||
            node.config.src === "https://images.unsplash.com/photo-1518709268805-4e9042af9f23?w=1200&q=80");
        const rawSrc =
          isBannerPlaceholder && liveData?.bannerUrl ? liveData.bannerUrl : node.config.src;
        const src =
          node.type === "banner-image"
            ? formatBannerUrl(rawSrc, liveData?.discordId) ||
              (rawSrc && (rawSrc.startsWith("http") || rawSrc.startsWith("/")) ? rawSrc : null)
            : rawSrc;
        const radius = node.style.borderRadius ?? 10;
        const imgOverlayCss = node.config.imageOverlayEnabled
          ? compileGradientLayersCss(node.config.imageOverlayGradients, {
              colorA: "#6366f1",
              colorB: "#ec4899",
              angle: 135,
              opacity: 0.45,
            })
          : undefined;
        const crop = node.config.imageCrop;
        const hasValidCrop = Boolean(
          crop &&
          Number.isFinite(crop.contentWidth) &&
          crop.contentWidth > 0 &&
          Number.isFinite(crop.contentHeight) &&
          crop.contentHeight > 0
        );
        const contentFilter =
          node.style.blur && node.style.blur > 0
            ? `blur(${node.style.blur}px)`
            : undefined;
        const boxShadow =
          node.style.shadowBlur && node.style.shadowBlur > 0
            ? `${node.style.shadowOffsetX ?? 0}px ${node.style.shadowOffsetY ?? 8}px ${node.style.shadowBlur}px ${node.style.shadowColor || "rgba(0,0,0,0.6)"}`
            : undefined;
        return (
          <div
            className="w-full h-full overflow-hidden bg-[#111116] relative"
            style={{
              borderRadius: `${radius}px`,
              borderWidth: `${node.style.borderWidth ?? 0}px`,
              borderColor: node.style.borderColor || "#272730",
              borderStyle: node.style.borderStyle || "solid",
              boxShadow,
            }}
          >
            {src ? (
              <img
                src={src}
                alt={node.name}
                draggable={false}
                className={
                  hasValidCrop
                    ? "select-none pointer-events-none max-w-none max-h-none"
                    : "w-full h-full select-none pointer-events-none"
                }
                style={
                  hasValidCrop && crop
                    ? {
                        position: "absolute",
                        left: `${crop.offsetX}px`,
                        top: `${crop.offsetY}px`,
                        width: `${crop.contentWidth}px`,
                        height: `${crop.contentHeight}px`,
                        objectFit: "fill",
                        filter: contentFilter,
                      }
                    : {
                        objectFit: node.config.fit || "cover",
                        objectPosition: node.config.objectPosition || "center",
                        filter: contentFilter,
                      }
                }
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center text-neutral-500 font-mono text-[10px]">
                <ImageIcon size={16} className="mb-1 opacity-60" />
                <span>No Image</span>
              </div>
            )}
            {imgOverlayCss && (
              <div
                className="absolute inset-0 pointer-events-none"
                style={{ backgroundImage: imgOverlayCss }}
                data-testid={`image-gradient-overlay-${node.id}`}
              />
            )}
          </div>
        );
      }

      case "profile-image": {
        const isDefaultPlaceholderAvatar =
          !node.config.src ||
          node.config.src === "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&q=80";
        const avatarSrc =
          isDefaultPlaceholderAvatar && liveData?.avatarUrl ? liveData.avatarUrl : node.config.src;
        const isCircleAvatar = node.config.avatarShape === "circle";
        const minDim = Math.max(24, Math.min(node.width, node.height));
        const shapeRadiusPx = isCircleAvatar
          ? minDim / 2
          : node.config.avatarShape === "square"
            ? 0
            : Math.min(minDim / 2, Math.max(0, node.style.borderRadius ?? 14));
        const shapeRadius = isCircleAvatar
          ? "9999px"
          : node.config.avatarShape === "square"
            ? "0px"
            : `${node.style.borderRadius ?? 14}px`;
        const dotSize = Math.max(10, Math.min(20, Math.round(minDim * 0.22)));
        const dotBorder = Math.max(2, Math.round(dotSize * 0.16));
        // 45° bottom-right corner perimeter inset along the rounded/circular edge
        const cornerInset = Math.round(shapeRadiusPx * (1 - Math.SQRT1_2));
        const dotOffset = cornerInset - Math.round(dotSize * 0.25);
        const avatarOverlayCss = node.config.imageOverlayEnabled
          ? compileGradientLayersCss(node.config.imageOverlayGradients, {
              colorA: "#6366f1",
              colorB: "#ec4899",
              angle: 135,
              opacity: 0.45,
            })
          : undefined;
        return (
          <div className="relative w-full h-full flex items-center justify-center">
            <div
              className="relative shrink-0"
              style={{
                width: isCircleAvatar ? `${minDim}px` : "100%",
                height: isCircleAvatar ? `${minDim}px` : "100%",
              }}
              data-testid={`avatar-wrapper-${node.id}`}
              data-avatar-shape={node.config.avatarShape || "rounded"}
            >
              <div
                className="w-full h-full overflow-hidden bg-[#131318] relative"
                style={{
                  borderRadius: shapeRadius,
                  borderWidth: `${node.style.borderWidth ?? 2}px`,
                  borderColor: node.style.borderColor || "#52525b",
                  borderStyle: node.style.borderStyle || "solid",
                  boxShadow: node.style.shadowBlur
                    ? `0 8px ${node.style.shadowBlur}px ${node.style.shadowColor || "rgba(0,0,0,0.65)"}`
                    : undefined,
                }}
              >
                {avatarSrc ? (
                  (() => {
                    const pCrop = node.config.imageCrop;
                    const hasPCrop = Boolean(
                      pCrop &&
                      Number.isFinite(pCrop.contentWidth) &&
                      pCrop.contentWidth > 0 &&
                      Number.isFinite(pCrop.contentHeight) &&
                      pCrop.contentHeight > 0
                    );
                    const pFilter =
                      node.style.blur && node.style.blur > 0
                        ? `blur(${node.style.blur}px)`
                        : undefined;
                    return (
                      <img
                        src={avatarSrc}
                        alt={node.name}
                        draggable={false}
                        className={
                          hasPCrop
                            ? "select-none pointer-events-none max-w-none max-h-none"
                            : "w-full h-full select-none pointer-events-none"
                        }
                        style={
                          hasPCrop && pCrop
                            ? {
                                position: "absolute",
                                left: `${pCrop.offsetX}px`,
                                top: `${pCrop.offsetY}px`,
                                width: `${pCrop.contentWidth}px`,
                                height: `${pCrop.contentHeight}px`,
                                objectFit: "fill",
                                filter: pFilter,
                              }
                            : {
                                objectFit: node.config.fit || "cover",
                                objectPosition: node.config.objectPosition || "center",
                                filter: pFilter,
                              }
                        }
                      />
                    );
                  })()
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-xs font-mono text-neutral-500">
                    PFP
                  </div>
                )}
                {avatarOverlayCss && (
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{ backgroundImage: avatarOverlayCss }}
                    data-testid={`image-gradient-overlay-${node.id}`}
                  />
                )}
              </div>
              {node.config.showStatusDot && (() => {
                const syncDiscord = node.config.syncStatusWithDiscord !== false;
                const rawLiveStatus = liveData?.accountStatus ?? liveData?.discordPresence?.status;
                const resolvedStatus: "online" | "idle" | "dnd" | "offline" = syncDiscord
                  ? rawLiveStatus === "online" ||
                    rawLiveStatus === "idle" ||
                    rawLiveStatus === "dnd" ||
                    rawLiveStatus === "offline"
                    ? rawLiveStatus
                    : liveData
                    ? "offline"
                    : "online"
                  : node.config.manualStatus || "online";
                const animateStatus = node.config.statusAnimationEnabled !== false;
                const statusBg =
                  resolvedStatus === "online"
                    ? node.config.statusColor || "#23a55a"
                    : resolvedStatus === "idle"
                    ? "#f0b232"
                    : resolvedStatus === "dnd"
                    ? "#f23f43"
                    : "#80848e";

                return (
                  <span
                    className="absolute rounded-full border-[#0b0b0e] box-border pointer-events-none flex items-center justify-center"
                    style={{
                      width: `${dotSize}px`,
                      height: `${dotSize}px`,
                      right: `${dotOffset}px`,
                      bottom: `${dotOffset}px`,
                      borderWidth: `${dotBorder}px`,
                      borderStyle: "solid",
                      backgroundColor: resolvedStatus === "offline" ? "#0b0b0e" : statusBg,
                    }}
                    data-testid={`avatar-status-dot-${node.id}`}
                    data-status={resolvedStatus}
                    data-status-sync={syncDiscord ? "discord" : "manual"}
                    aria-label={`Status: ${resolvedStatus}`}
                  >
                    {resolvedStatus === "online" && animateStatus && (
                      <span
                        className="absolute inset-0 rounded-full motion-safe:animate-ping opacity-40"
                        style={{ backgroundColor: statusBg }}
                      />
                    )}
                    {resolvedStatus === "idle" && (
                      <svg viewBox="0 0 16 16" className="w-full h-full" aria-hidden="true">
                        <circle cx="8" cy="8" r="8" fill="#f0b232" />
                        <circle cx="5.2" cy="5.2" r="5.2" fill="#0b0b0e" />
                      </svg>
                    )}
                    {resolvedStatus === "dnd" && (
                      <span className="w-[62%] h-[20%] rounded-full bg-[#0b0b0e] block" />
                    )}
                    {resolvedStatus === "offline" && (
                      <span className="w-full h-full rounded-full border-[2.5px] border-[#80848e] box-border block" />
                    )}
                  </span>
                );
              })()}
            </div>
          </div>
        );
      }

      case "name-text": {
        const fontSize =
          (deviceMode === "mobile" && node.responsive.fontSizeOverride?.mobile) ||
          (deviceMode === "tablet" && node.responsive.fontSizeOverride?.tablet) ||
          node.config.fontSize ||
          22;
        const nameTextGrad =
          node.config.textFillType === "gradient"
            ? compileTextGradientStyle(node.config.textGradients, node.config.color || "#ffffff")
            : null;
        const nameBadgeConfig = normalizeNameBadgeConfig(node);
        return (
          <div
            className="w-full h-full flex items-center gap-1.5 overflow-hidden select-none"
            style={{
              justifyContent:
                node.config.textAlign === "center"
                  ? "center"
                  : node.config.textAlign === "right"
                    ? "flex-end"
                    : "flex-start",
              fontFamily: node.config.fontFamily || "Space Grotesk, sans-serif",
              fontSize: `${fontSize}px`,
              fontWeight: node.config.fontWeight ?? 700,
              color: node.config.color || "#ffffff",
              letterSpacing: `${node.config.letterSpacing ?? 0.4}px`,
              lineHeight: node.config.lineHeight ?? 1.15,
            }}
          >
            <span
              className="truncate min-w-0"
              style={nameTextGrad || undefined}
              data-text-gradient={nameTextGrad ? "true" : undefined}
            >
              {node.config.text && node.config.text !== "PIXEL USER"
                ? node.config.text
                : liveData?.displayName || liveData?.username || node.config.text || "PIXEL USER"}
            </span>
            {nameBadgeConfig && (
              <UnifiedBadge
                config={nameBadgeConfig}
                dataTestId={`name-badge-${node.id}`}
              />
            )}
          </div>
        );
      }

      case "subtitle": {
        const fontSize =
          (deviceMode === "mobile" && node.responsive.fontSizeOverride?.mobile) ||
          (deviceMode === "tablet" && node.responsive.fontSizeOverride?.tablet) ||
          node.config.fontSize ||
          12;
        const subTextGrad =
          node.config.textFillType === "gradient"
            ? compileTextGradientStyle(node.config.textGradients, node.config.color || "#a1a1aa")
            : null;
        return (
          <div
            className="w-full h-full flex items-center justify-between gap-2 overflow-hidden select-none"
            style={{
              fontFamily: node.config.fontFamily || "JetBrains Mono, monospace",
              fontSize: `${fontSize}px`,
              fontWeight: node.config.fontWeight ?? 500,
              color: node.config.color || "#a1a1aa",
              letterSpacing: `${node.config.letterSpacing ?? 0.2}px`,
              lineHeight: node.config.lineHeight ?? 1.3,
              textAlign: node.config.textAlign || "left",
            }}
          >
            <span className="truncate flex-1" style={subTextGrad || undefined}>
              {node.config.text && !node.config.text.startsWith("@pixeluser")
                ? node.config.text
                : liveData?.username
                  ? `@${liveData.username}${
                      node.config.text?.includes("·")
                        ? ` · ${node.config.text.split("·").slice(1).join("·").trim()}`
                        : ""
                    }`
                  : node.config.text || "@pixeluser"}
            </span>
            {node.config.statusPillActive && node.config.statusPillText && (
              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-[#121216] border border-[#26262f] text-[10px] font-mono text-neutral-300 shrink-0">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                {node.config.statusPillText}
              </span>
            )}
          </div>
        );
      }

      case "description": {
        const fontSize =
          (deviceMode === "mobile" && node.responsive.fontSizeOverride?.mobile) ||
          (deviceMode === "tablet" && node.responsive.fontSizeOverride?.tablet) ||
          node.config.fontSize ||
          12;
        const overflowMode = node.config.overflowBehavior || "wrap";
        const descTextGrad =
          node.config.textFillType === "gradient"
            ? compileTextGradientStyle(node.config.textGradients, node.config.color || "#d4d4d8")
            : null;
        return (
          <div
            className={`w-full h-full select-none ${overflowMode === "ellipsis" ? "truncate" : "overflow-hidden"}`}
            style={{
              fontFamily: node.config.fontFamily || "JetBrains Mono, monospace",
              fontSize: `${fontSize}px`,
              fontWeight: node.config.fontWeight ?? 400,
              color: node.config.color || "#d4d4d8",
              textAlign: node.config.textAlign || "left",
              lineHeight: node.config.lineHeight ?? 1.45,
              maxWidth: node.config.maxWidth ? `${node.config.maxWidth}px` : undefined,
              whiteSpace: overflowMode === "wrap" ? "pre-wrap" : "nowrap",
              wordBreak: "break-word",
            }}
          >
            <span style={descTextGrad || undefined}>
              {node.config.text || liveData?.bio || "Profile bio description."}
            </span>
          </div>
        );
      }

      case "badges-group": {
        const badges = (node.config.badges || []).filter((b) => b.visible);
        const groupGap = node.style.gap ?? 6;
        const groupScale = node.config.contentScale ?? 1;
        return (
          <div
            className="w-full h-full flex items-center flex-wrap overflow-visible select-none"
            style={{ gap: `${groupGap}px` }}
          >
            {badges.length === 0 ? (
              <span className="text-[10px] font-mono text-neutral-500">No visible badges</span>
            ) : (
              badges.map((badge) => {
                const cfg = normalizeLegacyBadgeItemConfig(badge);
                const scaledCfg =
                  groupScale !== 1
                    ? {
                        ...cfg,
                        icon: { ...cfg.icon, size: Math.max(8, Math.round(cfg.icon.size * groupScale)) },
                        text: { ...cfg.text, fontSize: Math.max(8, Math.round(cfg.text.fontSize * groupScale)) },
                      }
                    : cfg;
                return (
                  <UnifiedBadge
                    key={badge.id}
                    config={scaledCfg}
                    title={badge.tooltip || badge.label}
                    dataTestId={`badges-group-item-${badge.id}`}
                  />
                );
              })
            )}
          </div>
        );
      }

      case "separator": {
        return (
          <div className="w-full h-full flex items-center">
            <div
              className="w-full"
              style={{
                borderTopWidth: `${node.config.separatorThickness ?? 1}px`,
                borderTopStyle: node.config.separatorStyle || "solid",
                borderTopColor: node.config.separatorColor || "#272730",
              }}
            />
          </div>
        );
      }

      case "music-display": {
        const hasLiveTrack = Boolean(liveData?.musicTitle);
        const showConfigured = !node.config.useLiveActivity || hasLiveTrack;
        const trackTitle = node.config.useLiveActivity
          ? liveData?.musicTitle || node.config.trackName
          : node.config.trackName;
        const artist = node.config.useLiveActivity
          ? liveData?.musicArtist || node.config.artist
          : node.config.artist;
        const accent = node.config.accentColor || "#22c55e";
        const musicGrad =
          node.style.backgroundType === "gradient"
            ? compileGradientLayersCss(
                node.style.backgroundGradients,
                {
                  colorA: node.style.backgroundColor || "#111116",
                  colorB: node.style.backgroundGradientTo || "#1a1a28",
                  angle: node.style.backgroundGradientAngle ?? 135,
                  opacity: node.style.backgroundOpacity ?? 1,
                },
                node.style.backgroundOpacity ?? 1
              )
            : undefined;

        const musicScale = node.config.contentScale ?? 1;
        const musicFontSize = node.config.fontSize ?? Math.max(9, Math.round(11 * musicScale));
        const musicSubSize = Math.max(8, Math.round(musicFontSize * 0.85));
        const musicArtworkSize = node.config.iconSize ?? Math.max(16, Math.round(36 * musicScale));
        const musicFontFamily = node.config.fontFamily || "JetBrains Mono, monospace";
        const musicPad = node.style.padding ?? Math.max(4, Math.round(10 * musicScale));

        return (
          <div
            className="w-full h-full flex flex-col justify-between overflow-hidden select-none"
            style={{
              padding: `${musicPad}px`,
              fontFamily: musicFontFamily,
              backgroundColor: node.style.backgroundColor || "#111116",
              backgroundImage: musicGrad,
              borderColor: node.style.borderColor || "#272730",
              borderWidth: `${node.style.borderWidth ?? 1}px`,
              borderStyle: "solid",
              borderRadius: `${node.style.borderRadius ?? 12}px`,
            }}
          >
            <div
              className="flex items-center justify-between text-neutral-400"
              style={{ fontSize: `${musicSubSize}px` }}
            >
              <span className="inline-flex items-center gap-1.5 font-semibold text-neutral-200">
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: accent }} />
                Listening to {node.config.musicPlatform || "Spotify"}
              </span>
              {node.config.isPlaying ? (
                <Pause size={Math.max(8, Math.round(musicSubSize * 1.1))} />
              ) : (
                <Play size={Math.max(8, Math.round(musicSubSize * 1.1))} />
              )}
            </div>

            {showConfigured && trackTitle ? (
              <>
                <div className="flex items-center gap-2.5 min-w-0 my-1">
                  <div
                    className="rounded-md overflow-hidden bg-[#1a1a22] border border-white/10 shrink-0 flex items-center justify-center"
                    style={{ width: `${musicArtworkSize}px`, height: `${musicArtworkSize}px` }}
                  >
                    {node.config.artworkUrl ? (
                      <img
                        src={node.config.artworkUrl}
                        alt={trackTitle}
                        className="w-full h-full object-cover"
                        draggable={false}
                      />
                    ) : (
                      <Music
                        size={Math.max(10, Math.round(musicArtworkSize * 0.4))}
                        className="text-neutral-400"
                      />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div
                      className="font-bold text-white truncate"
                      style={{ fontSize: `${musicFontSize}px` }}
                    >
                      {trackTitle}
                    </div>
                    <div
                      className="text-neutral-400 truncate"
                      style={{ fontSize: `${musicSubSize}px` }}
                    >
                      {artist || "Unknown Artist"}
                    </div>
                  </div>
                </div>
                <div
                  className="flex items-center gap-2 text-neutral-500"
                  style={{ fontSize: `${musicSubSize}px` }}
                >
                  <div className="flex-1 h-1 rounded-full bg-white/10 overflow-hidden">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.max(0, Math.min(100, node.config.progressPercent ?? 45))}%`,
                        backgroundColor: accent,
                      }}
                    />
                  </div>
                  <span className="shrink-0 tabular-nums">
                    {node.config.elapsedText || "0:00"}/{node.config.durationText || "0:00"}
                  </span>
                </div>
              </>
            ) : (
              <div className="flex-1 flex items-center text-neutral-500" style={{ fontSize: `${musicSubSize}px` }}>
                {node.config.musicEmptyText || "No audio currently playing"}
              </div>
            )}
          </div>
        );
      }

      case "custom-rpc": {
        const live = liveData?.discordPresence;
        const liveIsCustom = Boolean(live && live.activitySource === "custom" && live.hasActivity);
        const liveHasRenderable = Boolean(
          live &&
            (live.hasActivity || live.appName || live.name || live.details) &&
            (live.status !== "offline" || liveIsCustom)
        );
        const activeLive = node.config.useLiveRpc !== false && liveHasRenderable ? live : null;
        const vm = activeLive ? resolveUniversalRpcViewModel(activeLive, rpcNowMs) : null;
        const appName = vm ? vm.title : node.config.appName;
        const details = vm ? vm.details : node.config.details;
        const state = vm ? vm.state : node.config.state;
        const image = activeLive
          ? activeLive.largeImage || node.config.largeImage
          : node.config.largeImage;
        const smallImage =
          node.config.rpcShowSecondaryBadge !== false
            ? activeLive
              ? activeLive.smallImage || ""
              : node.config.appIcon || ""
            : "";
        const liveStatusVal = live?.status || node.config.statusIndicator || (activeLive ? "online" : "offline");
        const statusDot =
          activeLive
            ? "#22c55e"
            : liveStatusVal === "dnd"
              ? "#ef4444"
              : liveStatusVal === "idle"
                ? "#f59e0b"
                : "#71717a";
        const fallbackButtons = activeLive
          ? (activeLive.buttons || [])
              .map((b, i) => ({ id: `fb-btn-${i}`, label: b.label, href: sanitizeExternalUrl(b.url) }))
              .filter((b): b is { id: string; label: string; href: string } => Boolean(b.label && b.href))
          : [];

        const safeStreamUrl =
          vm?.numericType === 1 && activeLive?.streamUrl
            ? sanitizeExternalUrl(activeLive.streamUrl)
            : null;
        const liveViewers = liveData?.liveViewerCount ?? 0;

        return (
          <div
            className="w-full h-full p-3.5 flex flex-col gap-2.5 overflow-hidden select-none"
            style={{
              backgroundColor: node.style.backgroundColor || "#111116",
              borderColor: node.style.borderColor || "#272730",
              borderWidth: `${node.style.borderWidth ?? 1}px`,
              borderStyle: "solid",
              borderRadius: `${node.style.borderRadius ?? 14}px`,
            }}
          >
            <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-300">
              <span className="inline-flex items-center gap-1.5 font-semibold truncate">
                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: statusDot }} />
                <span className="truncate">{vm ? vm.heading : "Custom RPC"}</span>
              </span>
              {safeStreamUrl ? (
                <div className="inline-flex items-center gap-1.5 shrink-0">
                  <span
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/10 text-[9px] font-mono text-neutral-200 tabular-nums"
                    data-testid="custom-rpc-live-viewers"
                  >
                    {liveViewers.toLocaleString()} watching
                  </span>
                  {!isInteractive ? (
                    <a
                      href={safeStreamUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="custom-rpc-live-btn"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-purple-600/30 hover:bg-purple-600/50 border border-purple-500/60 text-[9px] font-mono font-bold text-purple-100 transition-colors"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-pulse" />
                      <span>LIVE</span>
                      <ExternalLink size={9} />
                    </a>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-purple-600/30 border border-purple-500/60 text-[9px] font-mono font-bold text-purple-100">
                      LIVE
                    </span>
                  )}
                </div>
              ) : (
                !vm && (
                  <span className="inline-flex items-center gap-1 uppercase text-[9px] text-neutral-400 font-mono">
                    {liveStatusVal}
                  </span>
                )
              )}
            </div>

            {appName ? (
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <div className="relative w-20 h-20 rounded-xl overflow-visible bg-[#181820] border border-white/10 shrink-0 flex items-center justify-center">
                  {image ? (
                    <img
                      src={image}
                      alt={appName}
                      className="w-full h-full object-cover rounded-xl"
                      draggable={false}
                    />
                  ) : (
                    <Activity size={24} className="text-neutral-400" />
                  )}
                  {smallImage && (
                    <div className="absolute -right-1 -bottom-1 w-6 h-6 rounded-full border-2 border-[#111116] bg-[#18181f] overflow-hidden">
                      <img src={smallImage} alt="" className="w-full h-full object-cover" draggable={false} />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1 flex flex-col justify-center gap-0.5">
                  <div className="text-[14px] font-bold text-white truncate leading-tight">{appName}</div>
                  {details && (
                    <div className="text-[12px] text-neutral-300 truncate leading-snug">{details}</div>
                  )}
                  {state && (
                    <div className="text-[11px] text-neutral-400 truncate leading-snug">{state}</div>
                  )}
                  {vm?.hasProgress ? (
                    <div className="flex items-center gap-2 mt-1.5 text-[10px] font-mono text-neutral-400 tabular-nums">
                      <span className="shrink-0">{vm.elapsedLabel}</span>
                      <div className="flex-1 h-1.5 rounded-full bg-white/15 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-white transition-[width] duration-300"
                          style={{ width: `${vm.progressPct}%` }}
                        />
                      </div>
                      <span className="shrink-0">{vm.totalLabel}</span>
                    </div>
                  ) : vm?.timerSummaryLabel ? (
                    <div className="mt-1 text-[10px] font-mono text-neutral-400 tabular-nums">
                      {vm.timerSummaryLabel}
                    </div>
                  ) : null}
                  {fallbackButtons.length > 0 && !(!isInteractive && isOwner) && (
                    <div className="flex flex-wrap items-center gap-1.5 mt-2">
                      {fallbackButtons.slice(0, 2).map((btn) =>
                        !isInteractive ? (
                          <a
                            key={btn.id}
                            href={btn.href}
                            target={btn.href.startsWith("http") ? "_blank" : undefined}
                            rel={btn.href.startsWith("http") ? "noopener noreferrer" : undefined}
                            className="flex-1 min-w-[84px] h-7 px-2.5 rounded-md bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-semibold text-white flex items-center justify-center gap-1 truncate transition-colors"
                          >
                            <span className="truncate">{btn.label}</span>
                            <ExternalLink size={10} className="shrink-0 opacity-75" />
                          </a>
                        ) : (
                          <div
                            key={btn.id}
                            className="flex-1 min-w-[84px] h-7 px-2.5 rounded-md bg-white/10 border border-white/15 text-[11px] font-semibold text-white flex items-center justify-center gap-1 truncate"
                          >
                            <span className="truncate">{btn.label}</span>
                            <ExternalLink size={10} className="shrink-0 opacity-75" />
                          </div>
                        )
                      )}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="flex-1 flex items-center text-[10px] text-neutral-500 font-mono">
                {node.config.rpcEmptyText || "No active Discord RPC session"}
              </div>
            )}
          </div>
        );
      }

      case "social-group": {
        const items = (node.config.socialItems || []).filter((i) => i.visible);
        const padL = node.style.paddingLeft ?? node.style.paddingX ?? node.style.padding ?? 0;
        const padR = node.style.paddingRight ?? node.style.paddingX ?? node.style.padding ?? 0;
        const padT = node.style.paddingTop ?? node.style.paddingY ?? node.style.padding ?? 0;
        const padB = node.style.paddingBottom ?? node.style.paddingY ?? node.style.padding ?? 0;
        return (
          <div
            className="w-full h-full box-border flex items-center flex-wrap gap-2 overflow-visible select-none"
            style={{
              paddingLeft: padL ? `${padL}px` : undefined,
              paddingRight: padR ? `${padR}px` : undefined,
              paddingTop: padT ? `${padT}px` : undefined,
              paddingBottom: padB ? `${padB}px` : undefined,
            }}
            data-testid={`social-group-${node.id}`}
          >
            {items.length === 0 ? (
              <span className="text-[10px] font-mono text-neutral-500">No social links configured</span>
            ) : (
              items.map((item) => {
                const def = resolvePlatformDef(item.platform, item.label);
                const safeHref = sanitizeExternalUrl(item.url);
                const badgeCfg = normalizeSocialBadgeConfig(
                  item,
                  node.config.socialBadgeConfig,
                  def.brandColor,
                  def.name
                );
                const badgeEl = (
                  <UnifiedBadge
                    config={badgeCfg}
                    title={item.tooltip || item.label || def.name}
                    dataTestId={`social-badge-${item.id}`}
                    renderCustomIcon={(size, color) => (
                      <PlatformIcon id={item.platform} size={size} color={color} />
                    )}
                  />
                );
                if (!isInteractive && safeHref) {
                  return (
                    <a
                      key={item.id}
                      href={safeHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={item.tooltip || item.label || def.name}
                      className="inline-flex items-center hover:opacity-90 transition-opacity"
                    >
                      {badgeEl}
                    </a>
                  );
                }
                return (
                  <div
                    key={item.id}
                    title={item.tooltip || item.label || def.name}
                    className="inline-flex items-center"
                  >
                    {badgeEl}
                  </div>
                );
              })
            )}
          </div>
        );
      }

      case "custom-component": {
        const modGrad =
          node.style.backgroundType === "gradient"
            ? compileGradientLayersCss(
                node.style.backgroundGradients,
                {
                  colorA: node.style.backgroundColor || "#121217",
                  colorB: node.style.backgroundGradientTo || "#1a1a28",
                  angle: node.style.backgroundGradientAngle ?? 135,
                  opacity: node.style.backgroundOpacity ?? 1,
                },
                node.style.backgroundOpacity ?? 1
              )
            : undefined;
        const modTitleSize = node.config.fontSize ?? Math.max(9, Math.round(12 * (node.config.contentScale ?? 1)));
        const modSubSize = Math.max(8, Math.round(modTitleSize * 0.75));
        return (
          <div
            className="w-full h-full p-2.5 flex flex-col justify-between select-none overflow-hidden"
            style={{
              fontFamily: node.config.fontFamily || "JetBrains Mono, monospace",
              backgroundColor: node.style.backgroundColor || "#121217",
              backgroundImage: modGrad,
              borderColor: node.style.borderColor || "#262630",
              borderWidth: `${node.style.borderWidth ?? 1}px`,
              borderStyle: "solid",
              borderRadius: `${node.style.borderRadius ?? 10}px`,
            }}
          >
            <div className="flex items-center justify-between">
              <span
                className="uppercase tracking-wider text-neutral-400"
                style={{ fontSize: `${modSubSize}px` }}
              >
                {node.config.customSubtitle || "MODULE"}
              </span>
              {node.config.customBadge && (
                <span
                  className="px-1.5 py-0.5 rounded font-bold text-white"
                  style={{
                    backgroundColor: node.config.accentColor || "#d71920",
                    fontSize: `${modSubSize}px`,
                  }}
                >
                  {node.config.customBadge}
                </span>
              )}
            </div>
            <div
              className="font-bold text-white truncate"
              style={{ fontSize: `${modTitleSize}px`, color: node.config.color || "#ffffff" }}
            >
              {node.config.customTitle || node.name}
            </div>
          </div>
        );
      }

      case "shape": {
        const shapeGrad =
          node.style.backgroundType === "gradient"
            ? compileGradientLayersCss(
                node.style.backgroundGradients,
                {
                  colorA: node.style.backgroundColor || node.config.shapeFill || "#1a1a22",
                  colorB: node.style.backgroundGradientTo || "#6366f1",
                  angle: node.style.backgroundGradientAngle ?? 135,
                  opacity: node.style.backgroundOpacity ?? 1,
                },
                node.style.backgroundOpacity ?? 1
              )
            : undefined;
        return (
          <div
            className="w-full h-full"
            style={{
              backgroundColor: node.style.backgroundColor || node.config.shapeFill || "#1a1a22",
              backgroundImage: shapeGrad,
              borderColor: node.config.shapeStroke || "#ffffff",
              borderWidth: `${node.config.shapeStrokeWidth ?? 1}px`,
              borderStyle: "solid",
              borderRadius:
                node.config.shapeKind === "circle"
                  ? "9999px"
                  : `${node.style.borderRadius ?? 8}px`,
            }}
          />
        );
      }

      case "sticker": {
        return (
          <div className="w-full h-full rounded-lg bg-[#141418] border border-white/15 flex items-center justify-center text-white">
            <Sparkles size={Math.max(16, Math.round(Math.min(node.width, node.height) * 0.55))} />
          </div>
        );
      }

      case "heart-like": {
        const count = likeState?.count ?? 0;
        const liked = Boolean(likeState?.liked);
        const accent = node.config.heartAccentColor || "#f43f5e";
        const showCount = node.config.heartShowCount !== false;
        const labelText = node.config.heartLabel?.trim();
        const bgColor = node.style.backgroundColor || "#111116";
        const bgOpacity = node.style.backgroundOpacity ?? 0.85;
        const radius = node.style.borderRadius ?? 9999;
        const scale = node.config.contentScale ?? 1;
        const padL = node.style.paddingLeft ?? node.style.paddingX ?? node.style.padding ?? 12;
        const padR = node.style.paddingRight ?? node.style.paddingX ?? node.style.padding ?? 12;
        const padT = node.style.paddingTop ?? node.style.paddingY ?? node.style.padding ?? 0;
        const padB = node.style.paddingBottom ?? node.style.paddingY ?? node.style.padding ?? 0;
        const heartIconSize = node.config.iconSize ?? Math.max(10, Math.round(14 * scale));
        const heartGap = node.style.gap ?? 8;
        const content = (
          <>
            <AnimatedHeart
              liked={liked}
              size={heartIconSize}
              accentColor={accent}
              unlikedColor="#e4e4e7"
            />
            {showCount && (
              <span className="font-semibold tracking-tight tabular-nums">
                {count.toLocaleString()}
              </span>
            )}
            {labelText && !showCount && <span className="truncate">{labelText}</span>}
          </>
        );

        const heartGrad =
          node.style.backgroundType === "gradient"
            ? compileGradientLayersCss(
                node.style.backgroundGradients,
                {
                  colorA: bgColor,
                  colorB: node.style.backgroundGradientTo || accent,
                  angle: node.style.backgroundGradientAngle ?? 135,
                  opacity: bgOpacity,
                },
                bgOpacity
              )
            : undefined;
        const commonStyle: React.CSSProperties = {
          backgroundColor: hexToRgbaSafe(bgColor, bgOpacity),
          backgroundImage: heartGrad,
          borderColor: node.style.borderColor || "#2a2a34",
          borderWidth: `${node.style.borderWidth ?? 1}px`,
          borderStyle: node.style.borderStyle || "solid",
          borderRadius: `${radius}px`,
          color: node.config.color || "#f4f4f5",
          fontFamily: node.config.fontFamily || "JetBrains Mono, monospace",
          fontSize: `${node.config.fontSize ?? 12}px`,
          gap: `${heartGap}px`,
          paddingLeft: `${padL}px`,
          paddingRight: `${padR}px`,
          paddingTop: padT ? `${padT}px` : undefined,
          paddingBottom: padB ? `${padB}px` : undefined,
        };

        if (!isInteractive && likeState?.onToggle) {
          return (
            <button
              type="button"
              onClick={likeState.onToggle}
              disabled={likeState.isLiking}
              data-testid={`public-heart-node-${node.id}`}
              data-heart-liked={liked ? "true" : "false"}
              data-heart-count={count}
              style={commonStyle}
              className="w-full h-full px-3 flex items-center justify-center gap-2 text-xs font-mono backdrop-blur-md transition-all cursor-pointer select-none hover:brightness-110 disabled:opacity-60"
              title={liked ? "Unlike profile" : "Like profile"}
            >
              {content}
            </button>
          );
        }

        return (
          <div
            style={commonStyle}
            data-testid={`builder-heart-node-${node.id}`}
            className="w-full h-full px-3 flex items-center justify-center gap-2 text-xs font-mono backdrop-blur-md select-none"
          >
            {content}
          </div>
        );
      }

      case "claim-profile": {
        const claimLabel = node.config.claimText?.trim() || "CLAIM YOUR OWN PROFILE ↗";
        const configuredSiteUrl =
          typeof process.env.NEXT_PUBLIC_SITE_URL === "string" && process.env.NEXT_PUBLIC_SITE_URL.trim()
            ? process.env.NEXT_PUBLIC_SITE_URL.trim().replace(/\/+$/, "")
            : "";
        const claimHref =
          configuredSiteUrl || (typeof window !== "undefined" ? window.location.origin : "/");
        const bgColor = node.style.backgroundColor || "#0b0b0f";
        const bgOpacity = node.style.backgroundOpacity ?? 0.65;
        const radius = node.style.borderRadius ?? 8;
        const claimGrad =
          node.style.backgroundType === "gradient"
            ? compileGradientLayersCss(
                node.style.backgroundGradients,
                {
                  colorA: bgColor,
                  colorB: node.style.backgroundGradientTo || "#262634",
                  angle: node.style.backgroundGradientAngle ?? 135,
                  opacity: bgOpacity,
                },
                bgOpacity
              )
            : undefined;
        const claimPadL = node.style.paddingLeft ?? node.style.paddingX ?? node.style.padding ?? 12;
        const claimPadR = node.style.paddingRight ?? node.style.paddingX ?? node.style.padding ?? 12;
        const claimPadT = node.style.paddingTop ?? node.style.paddingY ?? node.style.padding ?? 0;
        const claimPadB = node.style.paddingBottom ?? node.style.paddingY ?? node.style.padding ?? 0;
        const claimStyle: React.CSSProperties = {
          backgroundColor: hexToRgbaSafe(bgColor, bgOpacity),
          backgroundImage: claimGrad,
          borderColor: node.style.borderColor || "#2e2e38",
          borderWidth: `${node.style.borderWidth ?? 1}px`,
          borderStyle: node.style.borderStyle || "solid",
          borderRadius: `${radius}px`,
          fontSize: `${node.config.fontSize ?? 11}px`,
          paddingLeft: `${claimPadL}px`,
          paddingRight: `${claimPadR}px`,
          paddingTop: claimPadT ? `${claimPadT}px` : undefined,
          paddingBottom: claimPadB ? `${claimPadB}px` : undefined,
        };

        if (node.config.buttonBadgeConfig) {
          const btnCfg = {
            ...node.config.buttonBadgeConfig,
            id: node.id,
            name: claimLabel,
          };
          const badgeEl = (
            <UnifiedBadge
              config={btnCfg}
              fillContainer
              title={claimLabel}
              dataTestId={isInteractive ? `builder-claim-node-${node.id}` : `public-claim-node-${node.id}`}
              renderCustomIcon={(size, color) => (
                <ExternalLink size={size} style={{ color }} className="shrink-0" />
              )}
            />
          );
          if (!isInteractive) {
            return (
              <a
                href={claimHref}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full h-full inline-flex items-stretch transition-opacity hover:opacity-90"
              >
                {badgeEl}
              </a>
            );
          }
          return <div className="w-full h-full inline-flex items-stretch">{badgeEl}</div>;
        }

        if (!isInteractive) {
          return (
            <a
              href={claimHref}
              target="_blank"
              rel="noopener noreferrer"
              style={claimStyle}
              data-testid={`public-claim-node-${node.id}`}
              className="w-full h-full px-3 flex items-center justify-center text-white/80 hover:text-white hover:border-white/30 backdrop-blur-sm transition-all text-[11px] tracking-wide font-mono truncate select-none"
            >
              {claimLabel}
            </a>
          );
        }

        return (
          <div
            style={claimStyle}
            data-testid={`builder-claim-node-${node.id}`}
            className="w-full h-full px-3 flex items-center justify-center text-white/80 backdrop-blur-sm text-[11px] tracking-wide font-mono truncate select-none"
          >
            {claimLabel}
          </div>
        );
      }

      case "profile-badge": {
        const unifiedConfig = normalizeProfileBadgeNodeConfig(node);
        const padL = node.style.paddingLeft ?? node.style.paddingX ?? 0;
        const padR = node.style.paddingRight ?? node.style.paddingX ?? 0;
        const padT = node.style.paddingTop ?? node.style.paddingY ?? 0;
        const padB = node.style.paddingBottom ?? node.style.paddingY ?? 0;
        if (padL > 0 || padR > 0 || padT > 0 || padB > 0) {
          return (
            <div
              className="w-full h-full box-border flex items-center justify-center overflow-visible"
              style={{
                paddingLeft: `${padL}px`,
                paddingRight: `${padR}px`,
                paddingTop: `${padT}px`,
                paddingBottom: `${padB}px`,
              }}
            >
              <UnifiedBadge
                config={unifiedConfig}
                fillContainer
                dataTestId={`profile-badge-node-${node.id}`}
              />
            </div>
          );
        }
        return (
          <UnifiedBadge
            config={unifiedConfig}
            fillContainer
            dataTestId={`profile-badge-node-${node.id}`}
          />
        );
      }

      case "view-counter": {
        const bgColor = node.style.backgroundColor || "#111116";
        const bgOpacity = node.style.backgroundOpacity ?? 0.85;
        const radius = node.style.borderRadius ?? 9999;
        const textColor = node.config.color || "#ffffff";
        const fontSize = node.config.fontSize ?? 12;
        const showIcon = node.config.viewCounterShowIcon !== false;
        const rawViews = isInteractive ? liveData?.views ?? 0 : liveViews;
        const formatted = formatCompactViews(rawViews);
        const viewGrad =
          node.style.backgroundType === "gradient"
            ? compileGradientLayersCss(
                node.style.backgroundGradients,
                {
                  colorA: bgColor,
                  colorB: node.style.backgroundGradientTo || "#262634",
                  angle: node.style.backgroundGradientAngle ?? 135,
                  opacity: bgOpacity,
                },
                bgOpacity
              )
            : undefined;

        const viewPadL = node.style.paddingLeft ?? node.style.paddingX ?? node.style.padding ?? 12;
        const viewPadR = node.style.paddingRight ?? node.style.paddingX ?? node.style.padding ?? 12;
        const viewPadT = node.style.paddingTop ?? node.style.paddingY ?? node.style.padding ?? 0;
        const viewPadB = node.style.paddingBottom ?? node.style.paddingY ?? node.style.padding ?? 0;
        const viewIconSize =
          node.config.iconSize ??
          Math.max(12, Math.round(fontSize * 1.08));
        const viewGap = node.style.gap ?? 6;
        return (
          <div
            className="w-full h-full flex items-center justify-center backdrop-blur-md select-none overflow-hidden"
            style={{
              backgroundColor: hexToRgbaSafe(bgColor, bgOpacity),
              backgroundImage: viewGrad,
              borderColor: node.style.borderColor || "#2a2a34",
              borderWidth: `${node.style.borderWidth ?? 1}px`,
              borderStyle: node.style.borderStyle || "solid",
              borderRadius: `${radius}px`,
              color: textColor,
              fontFamily: node.config.fontFamily || "JetBrains Mono, monospace",
              gap: `${viewGap}px`,
              paddingLeft: `${viewPadL}px`,
              paddingRight: `${viewPadR}px`,
              paddingTop: viewPadT ? `${viewPadT}px` : undefined,
              paddingBottom: viewPadB ? `${viewPadB}px` : undefined,
              fontSize: `${fontSize}px`,
            }}
            title={`${rawViews.toLocaleString()} profile views`}
            data-testid={`view-counter-node-${node.id}`}
            data-raw-views={rawViews}
          >
            {showIcon && (
              <Eye size={viewIconSize} className="shrink-0 opacity-85" />
            )}
            <span className="font-bold tracking-tight truncate" data-testid={`view-counter-text-${node.id}`}>
              {formatted}
            </span>
          </div>
        );
      }

      case "rpc-icon":
      case "rpc-status":
      case "rpc-title":
      case "rpc-details":
      case "rpc-state":
      case "rpc-timestamp":
      case "rpc-achievement":
      case "rpc-buttons": {
        const live = liveData?.discordPresence || null;
        const parentEmbed = node.parentId ? nodes.find((p) => p.id === node.parentId) : null;
        const useLive =
          node.config.rpcDataSource !== "custom" &&
          node.config.useLiveRpc !== false &&
          parentEmbed?.config?.useLiveRpc !== false;
        const liveIsCustom = Boolean(live && live.activitySource === "custom" && (live.hasActivity || live.appName || live.name || live.details));
        const liveHasRenderable = Boolean(
          live &&
            (live.hasActivity || live.appName || live.name || live.details) &&
            (live.status !== "offline" || liveIsCustom)
        );
        const activeLive = useLive && liveHasRenderable ? live : null;
        const isOfflineLive = Boolean(useLive && !liveHasRenderable);

        if (node.type === "rpc-icon") {
          const isSmallBinding = node.config.rpcFieldBinding === "smallImage";
          const hasExplicitSmallSibling =
            !isSmallBinding &&
            Boolean(
              node.parentId &&
                nodes.some(
                  (sib) =>
                    sib.id !== node.id &&
                    sib.parentId === node.parentId &&
                    sib.visible !== false &&
                    sib.type === "rpc-icon" &&
                    sib.config?.rpcFieldBinding === "smallImage"
                )
            );
          const resolvedSrc = activeLive
            ? isSmallBinding
              ? activeLive.smallImage ||
                (activeLive.activitySource !== "custom" && node.config.rpcDataSource === "custom"
                  ? node.config.appIcon || node.config.src
                  : "")
              : activeLive.largeImage || node.config.largeImage || node.config.src
            : isOfflineLive && !isInteractive
              ? ""
              : isSmallBinding
                ? node.config.appIcon || node.config.src || ""
                : node.config.largeImage || node.config.src || "";
          if (!resolvedSrc && (!isInteractive || isSmallBinding)) {
            return null;
          }
          if (isSmallBinding && parentEmbed?.config?.rpcShowSecondaryBadge === false) {
            return null;
          }
          const smallSrc =
            isSmallBinding || hasExplicitSmallSibling
              ? ""
              : activeLive
                ? activeLive.activitySource === "custom"
                  ? activeLive.smallImage || ""
                  : activeLive.smallImage || node.config.appIcon || ""
                : isOfflineLive && !isInteractive
                  ? ""
                  : node.config.appIcon;
          const shape: "square" | "circle" =
            node.config.rpcImageShape === "circle" || node.config.rpcImageShape === "square"
              ? node.config.rpcImageShape
              : (node.style.borderRadius ?? 12) >= 999
                ? "circle"
                : "square";
          const isCircle = shape === "circle";
          const radius = isCircle ? 9999 : node.style.borderRadius ?? 12;
          const iconMinDim = Math.max(12, Math.min(node.width, node.height));
          const smallBadgeSize = Math.round(Math.max(14, Math.min(48, iconMinDim * 0.34)));
          const smallBadgeOffset = -Math.max(2, Math.round(smallBadgeSize * 0.14));
          const iconOverlayCss = node.config.imageOverlayEnabled
            ? compileGradientLayersCss(node.config.imageOverlayGradients, {
                colorA: "#6366f1",
                colorB: "#ec4899",
                angle: 135,
                opacity: 0.45,
              })
            : undefined;
          const iconBgGrad =
            node.style.backgroundType === "gradient"
              ? compileGradientLayersCss(node.style.backgroundGradients, {
                  colorA: node.style.backgroundColor || "#17171f",
                  colorB: node.style.backgroundGradientTo || "#262635",
                  angle: node.style.backgroundGradientAngle ?? 135,
                  opacity: node.style.backgroundOpacity ?? 1,
                })
              : undefined;

          return (
            <div
              className="w-full h-full relative overflow-visible select-none flex items-center justify-center"
              data-testid={`rpc-child-${node.type}`}
              data-rpc-binding={isSmallBinding ? "smallImage" : "largeImage"}
              data-rpc-shape={shape}
            >
              <div
                className="overflow-hidden flex items-center justify-center bg-[#17171f] relative"
                data-testid={`rpc-icon-frame-${node.id}`}
                style={{
                  width: isCircle ? `${iconMinDim}px` : "100%",
                  height: isCircle ? `${iconMinDim}px` : "100%",
                  borderRadius: isCircle ? "9999px" : `${radius}px`,
                  borderWidth: `${node.style.borderWidth ?? 1}px`,
                  borderStyle: node.style.borderStyle || "solid",
                  borderColor: node.style.borderColor || "#2a2a35",
                  backgroundColor: node.style.backgroundColor || "#17171f",
                  backgroundImage: iconBgGrad,
                }}
              >
                {resolvedSrc ? (
                  <img
                    src={resolvedSrc}
                    alt={activeLive?.appName || node.name}
                    className="w-full h-full pointer-events-none"
                    style={{
                      objectFit: node.config.fit || "cover",
                      objectPosition: node.config.objectPosition || "center",
                    }}
                    draggable={false}
                  />
                ) : (
                  <Gamepad2
                    size={Math.max(10, Math.round(iconMinDim * 0.42))}
                    className="text-neutral-500"
                  />
                )}
                {iconOverlayCss && (
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{ backgroundImage: iconOverlayCss }}
                    data-testid={`image-gradient-overlay-${node.id}`}
                  />
                )}
              </div>
              {!isSmallBinding && !hasExplicitSmallSibling && node.config.rpcShowSecondaryBadge !== false && smallSrc && (
                <div
                  className="absolute rounded-full border-2 border-[#111116] bg-[#18181f] overflow-hidden shadow-md"
                  style={{
                    width: `${smallBadgeSize}px`,
                    height: `${smallBadgeSize}px`,
                    right: `${smallBadgeOffset}px`,
                    bottom: `${smallBadgeOffset}px`,
                  }}
                  data-testid="rpc-small-image-badge"
                >
                  <img
                    src={smallSrc}
                    alt="Badge"
                    className="w-full h-full object-cover pointer-events-none"
                    draggable={false}
                  />
                </div>
              )}
            </div>
          );
        }

        const shouldWrapText = (fs: number) =>
          node.config.overflowBehavior === "wrap" ||
          (node.config.overflowBehavior !== "clip" &&
            node.config.overflowBehavior !== "ellipsis" &&
            node.height >= Math.round(fs * 2.2));

        const activeVm = activeLive ? resolveUniversalRpcViewModel(activeLive, rpcNowMs) : null;

        if (node.type === "rpc-status") {
          const statusLabel = activeVm
            ? activeVm.heading
            : isOfflineLive
              ? live?.status === "online" || live?.status === "idle" || live?.status === "dnd"
                ? `${live.status.toUpperCase()} · IDLE`
                : "OFFLINE"
              : node.config.rpcCustomLabel || "DISCORD RPC";
          const dotColor = activeLive
            ? "#22c55e"
            : live?.status === "dnd"
              ? "#ef4444"
              : live?.status === "idle"
                ? "#f59e0b"
                : useLive
                  ? "#71717a"
                  : node.config.accentColor || "#22c55e";
          const fs = node.config.fontSize ?? (activeVm ? 11 : 10);
          const wrap = shouldWrapText(fs);

          const statusTextGrad =
            node.config.textFillType === "gradient"
              ? compileTextGradientStyle(node.config.textGradients, node.config.color || "#d4d4d8")
              : null;

          const safeStreamUrl =
            activeVm?.numericType === 1 && activeLive?.streamUrl
              ? sanitizeExternalUrl(activeLive.streamUrl)
              : null;
          const liveViewers = liveData?.liveViewerCount ?? 0;

          return (
            <div
              className={`w-full h-full flex items-center gap-1.5 overflow-hidden select-none ${activeVm ? "" : "uppercase tracking-wider"}`}
              data-testid={`rpc-child-${node.type}`}
              style={{
                fontFamily: node.config.fontFamily || (activeVm ? "Inter, sans-serif" : "JetBrains Mono, monospace"),
                fontSize: `${fs}px`,
                fontWeight: node.config.fontWeight ?? (activeVm ? 600 : 700),
                color: activeVm ? node.config.color === "#a1a1aa" ? "#e4e4e7" : node.config.color || "#e4e4e7" : node.config.color || "#a1a1aa",
                justifyContent:
                  node.config.textAlign === "center"
                    ? "center"
                    : node.config.textAlign === "right"
                      ? "flex-end"
                      : "flex-start",
              }}
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: dotColor }}
              />
              <span
                className={wrap ? "break-words leading-tight" : "truncate"}
                style={{ textAlign: node.config.textAlign || "left", ...(statusTextGrad || {}) }}
              >
                {statusLabel}
              </span>
              {safeStreamUrl && (
                <span className="inline-flex items-center gap-1 ml-auto shrink-0">
                  <span
                    className="px-1.5 py-0.5 rounded bg-white/10 text-[9px] font-mono text-neutral-200 tabular-nums"
                    data-testid="rpc-status-live-viewers"
                  >
                    {liveViewers.toLocaleString()}
                  </span>
                  {!isInteractive ? (
                    <a
                      href={safeStreamUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="rpc-status-live-btn"
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-purple-600/30 hover:bg-purple-600/50 border border-purple-500/60 text-[9px] font-mono font-bold text-purple-100 transition-colors"
                    >
                      <span>LIVE</span>
                      <ExternalLink size={8} />
                    </a>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-purple-600/30 border border-purple-500/60 text-[9px] font-mono font-bold text-purple-100">
                      LIVE
                    </span>
                  )}
                </span>
              )}
            </div>
          );
        }

        if (node.type === "rpc-title") {
          const textVal = activeVm
            ? activeVm.title
            : isOfflineLive
              ? parentEmbed?.config?.rpcOfflineText || (isInteractive ? "Offline · No Active Game" : "Offline")
              : node.config.text || node.config.appName || "Active Application";
          const fs = node.config.fontSize ?? 15;
          const wrap = shouldWrapText(fs);
          const titleTextGrad =
            node.config.textFillType === "gradient"
              ? compileTextGradientStyle(node.config.textGradients, node.config.color || "#ffffff")
              : null;
          return (
            <div
              className="w-full h-full flex items-center overflow-hidden select-none"
              data-testid={`rpc-child-${node.type}`}
              style={{
                fontFamily: node.config.fontFamily || "Space Grotesk, sans-serif",
                fontSize: `${fs}px`,
                fontWeight: node.config.fontWeight ?? 700,
                lineHeight: node.config.lineHeight ?? 1.2,
                color: isOfflineLive && !isInteractive ? "#71717a" : node.config.color || "#ffffff",
              }}
            >
              <span
                className={`w-full ${wrap ? "break-words whitespace-normal" : "truncate"}`}
                style={{
                  textAlign: node.config.textAlign || "left",
                  ...(titleTextGrad || {}),
                }}
              >
                {textVal}
              </span>
            </div>
          );
        }

        if (node.type === "rpc-details") {
          const textVal = activeVm
            ? activeVm.details
            : isOfflineLive
              ? isInteractive
                ? "Discord is disconnected or idle"
                : ""
              : node.config.text || node.config.details || "";
          if (activeVm && !textVal && !isInteractive) {
            return null;
          }
          const fs = node.config.fontSize ?? 12;
          const wrap = shouldWrapText(fs);
          const detailsTextGrad =
            node.config.textFillType === "gradient"
              ? compileTextGradientStyle(node.config.textGradients, node.config.color || "#d4d4d8")
              : null;
          return (
            <div
              className="w-full h-full flex items-center overflow-hidden select-none"
              data-testid={`rpc-child-${node.type}`}
              style={{
                fontFamily: node.config.fontFamily || "Inter, sans-serif",
                fontSize: `${fs}px`,
                fontWeight: node.config.fontWeight ?? 500,
                lineHeight: node.config.lineHeight ?? 1.25,
                color: node.config.color || "#d4d4d8",
              }}
            >
              <span
                className={`w-full ${wrap ? "break-words whitespace-normal" : "truncate"}`}
                style={{ textAlign: node.config.textAlign || "left", ...(detailsTextGrad || {}) }}
              >
                {textVal}
              </span>
            </div>
          );
        }

        if (node.type === "rpc-state") {
          const partyArr = activeLive?.party?.size;
          const partyText =
            Array.isArray(partyArr) && partyArr.length >= 2
              ? ` (${partyArr[0]} of ${partyArr[1]})`
              : activeLive?.partySize && activeLive?.partyMax
                ? ` (${activeLive.partySize} of ${activeLive.partyMax})`
                : "";
          const baseState = activeLive
            ? activeLive.state || ""
            : isOfflineLive
              ? isInteractive
                ? "Launch any game or PixelRPC to sync"
                : ""
              : node.config.text || node.config.state || "";
          const textVal = activeVm
            ? activeVm.state
            : baseState
              ? `${baseState}${partyText}`
              : partyText.trim();
          if (activeVm && !textVal && !isInteractive) {
            return null;
          }
          const fs = node.config.fontSize ?? 11;
          const wrap = shouldWrapText(fs);
          const stateTextGrad =
            node.config.textFillType === "gradient"
              ? compileTextGradientStyle(node.config.textGradients, node.config.color || "#a1a1aa")
              : null;
          return (
            <div
              className="w-full h-full flex items-center overflow-hidden select-none"
              data-testid={`rpc-child-${node.type}`}
              style={{
                fontFamily: node.config.fontFamily || "JetBrains Mono, monospace",
                fontSize: `${fs}px`,
                fontWeight: node.config.fontWeight ?? 500,
                lineHeight: node.config.lineHeight ?? 1.25,
                color: node.config.color || "#a1a1aa",
              }}
            >
              <span
                className={`w-full ${wrap ? "break-words whitespace-normal" : "truncate"}`}
                style={{ textAlign: node.config.textAlign || "left", ...(stateTextGrad || {}) }}
              >
                {textVal}
              </span>
            </div>
          );
        }

        if (node.type === "rpc-timestamp") {
          if (activeVm) {
            if (!activeVm.hasTimestamps || !activeVm.timerSummaryLabel) {
              return null;
            }
            if (activeVm.hasProgress && node.width >= 145) {
              return (
                <div
                  className="w-full h-full flex items-center gap-2 overflow-hidden tabular-nums select-none"
                  data-testid={`rpc-child-${node.type}`}
                  style={{
                    fontFamily: node.config.fontFamily || "JetBrains Mono, monospace",
                    fontSize: `${node.config.fontSize ?? 10}px`,
                    fontWeight: node.config.fontWeight ?? 600,
                    color: node.config.color || "#a1a1aa",
                  }}
                >
                  <span className="shrink-0" data-testid="rpc-progress-elapsed">
                    {activeVm.elapsedLabel}
                  </span>
                  <div
                    className="flex-1 h-1.5 rounded-full bg-white/15 overflow-hidden"
                    data-testid="rpc-progress-bar"
                  >
                    <div
                      className="h-full rounded-full transition-[width] duration-300"
                      style={{
                        width: `${activeVm.progressPct}%`,
                        backgroundColor: node.config.accentColor || "#e4e4e7",
                      }}
                    />
                  </div>
                  <span className="shrink-0" data-testid="rpc-progress-total">
                    {activeVm.totalLabel}
                  </span>
                </div>
              );
            }
            return (
              <div
                className="w-full h-full flex items-center gap-1 overflow-hidden tabular-nums truncate select-none"
                data-testid={`rpc-child-${node.type}`}
                style={{
                  fontFamily: node.config.fontFamily || "JetBrains Mono, monospace",
                  fontSize: `${node.config.fontSize ?? 10}px`,
                  fontWeight: node.config.fontWeight ?? 600,
                  color: node.config.color || "#a1a1aa",
                  justifyContent:
                    node.config.textAlign === "left"
                      ? "flex-start"
                      : node.config.textAlign === "center"
                        ? "center"
                        : "flex-end",
                }}
              >
                <span className="truncate">{activeVm.timerSummaryLabel}</span>
              </div>
            );
          }

          let timerLabel = "";
          if (!isOfflineLive && node.config.startTimestampText) {
            timerLabel = node.config.startTimestampText;
          } else if (isInteractive && !activeLive) {
            timerLabel = "--:--";
          }
          if (!timerLabel) {
            return null;
          }

          return (
            <div
              className="w-full h-full flex items-center gap-1 overflow-hidden tabular-nums truncate select-none"
              data-testid={`rpc-child-${node.type}`}
              style={{
                fontFamily: node.config.fontFamily || "JetBrains Mono, monospace",
                fontSize: `${node.config.fontSize ?? 10}px`,
                fontWeight: node.config.fontWeight ?? 600,
                color: node.config.color || "#a1a1aa",
                justifyContent:
                  node.config.textAlign === "left"
                    ? "flex-start"
                    : node.config.textAlign === "center"
                      ? "center"
                      : "flex-end",
              }}
            >
              {timerLabel && <Clock size={10} className="shrink-0 opacity-70" />}
              <span className="truncate">{timerLabel}</span>
            </div>
          );
        }

        // Phase 5: No achievements or achievement placeholders may be rendered in the RPC activity banner
        if (node.type === "rpc-achievement") {
          return null;
        }

        // rpc-buttons:
        // 1. Hide activity buttons from the profile owner on their own public profile (visitors still see them).
        // 2. When a live activity is active, use ONLY that activity's synchronized buttons.
        if (!isInteractive && isOwner) {
          return null;
        }
        const configuredBtns = Array.isArray(node.config.rpcButtons)
          ? node.config.rpcButtons.filter((b) => b && typeof b.label === "string" && b.label.trim().length > 0)
          : [];
        const liveBtns =
          useLive && Array.isArray(activeLive?.buttons) && activeLive!.buttons!.length > 0
            ? activeLive!.buttons!
                .filter((b) => b && typeof b.label === "string" && b.label.trim().length > 0)
                .map((b, i) => ({
                  id: `live-btn-${i}`,
                  label: b.label.trim(),
                  url: b.url || "",
                }))
            : [];
        const rawButtonsToRender = useLive && activeLive ? liveBtns : isOfflineLive && !isInteractive ? [] : configuredBtns;
        const buttonsToRender = rawButtonsToRender
          .map((btn) => ({ ...btn, href: sanitizeExternalUrl(btn.url) }))
          .filter((btn): btn is typeof btn & { href: string } => Boolean(btn.href));

        if (buttonsToRender.length === 0 && (!isInteractive || Boolean(activeLive))) {
          return null;
        }

        return (
          <div
            className="w-full h-full flex flex-wrap items-stretch content-stretch overflow-hidden select-none"
            style={{ gap: `${node.style?.gap ?? 6}px` }}
            data-testid={`rpc-child-${node.type}`}
          >
            {buttonsToRender.length === 0 ? (
              <div className="w-full h-full rounded-md border border-dashed border-white/15 flex items-center justify-center text-[9px] text-neutral-500">
                No RPC buttons
              </div>
            ) : (
              buttonsToRender.slice(0, 2).map((btn) => {
                const href = btn.href;
                const baseBtnConfig = node.config.buttonBadgeConfig || createDefaultButtonBadgeConfig();
                const mergedBtnConfig = {
                  ...baseBtnConfig,
                  id: btn.id,
                  name: btn.label || "Link",
                };
                const badgeEl = (
                  <UnifiedBadge
                    config={mergedBtnConfig}
                    fillContainer
                    title={btn.label || "Link"}
                    dataTestId={`rpc-button-${btn.id}`}
                    renderCustomIcon={(size, color) => (
                      <ExternalLink size={size} style={{ color }} className="shrink-0" />
                    )}
                  />
                );
                if (!isInteractive && href) {
                  return (
                    <a
                      key={btn.id}
                      href={href}
                      target={href.startsWith("http") ? "_blank" : undefined}
                      rel={href.startsWith("http") ? "noopener noreferrer" : undefined}
                      className="flex-1 min-w-[84px] min-h-[24px] inline-flex items-stretch transition-opacity hover:opacity-90"
                    >
                      {badgeEl}
                    </a>
                  );
                }
                return (
                  <div
                    key={btn.id}
                    className="flex-1 min-w-[84px] min-h-[24px] inline-flex items-stretch"
                  >
                    {badgeEl}
                  </div>
                );
              })
            )}
          </div>
        );
      }

      default:
        return (
          <div className="w-full h-full border border-dashed border-white/20 flex items-center justify-center text-[10px] font-mono text-neutral-500">
            {node.name}
          </div>
        );
    }
    };

    const leafElement = renderLeafContent();
    const selfPaddedLeafTypes = new Set([
      "profile-badge",
      "heart-like",
      "claim-profile",
      "social-group",
      "view-counter",
    ]);
    const hasSidePadding =
      node.style.paddingLeft !== undefined ||
      node.style.paddingRight !== undefined ||
      node.style.paddingTop !== undefined ||
      node.style.paddingBottom !== undefined;
    if (hasSidePadding && !selfPaddedLeafTypes.has(node.type)) {
      const padL = node.style.paddingLeft ?? node.style.paddingX ?? node.style.padding ?? 0;
      const padR = node.style.paddingRight ?? node.style.paddingX ?? node.style.padding ?? 0;
      const padT = node.style.paddingTop ?? node.style.paddingY ?? node.style.padding ?? 0;
      const padB = node.style.paddingBottom ?? node.style.paddingY ?? node.style.padding ?? 0;
      return (
        <div
          className="w-full h-full box-border overflow-visible"
          style={{
            paddingLeft: padL ? `${padL}px` : undefined,
            paddingRight: padR ? `${padR}px` : undefined,
            paddingTop: padT ? `${padT}px` : undefined,
            paddingBottom: padB ? `${padB}px` : undefined,
          }}
        >
          {leafElement}
        </div>
      );
    }
    return leafElement;
  };

  const topLevelNodes = nodes
    .filter((n) => n.parentId === null && n.type !== "background" && n.visible)
    .filter((n) => !n.responsive?.hiddenOn?.includes(deviceMode))
    .sort((a, b) => a.zIndex - b.zIndex);

  // Full saved canvas dimensions (single source of truth shared between editor & public profile)
  const canvasW = Math.max(240, Number.isFinite(canvas.width) ? canvas.width : 1920);
  const canvasH = Math.max(240, Number.isFinite(canvas.height) ? canvas.height : 1080);

  const renderBackgroundLayer = () =>
    bg.visible ? (
      <div
        data-canvas-bg="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          opacity: bg.opacity,
          filter: bg.blur > 0 ? `blur(${bg.blur}px)` : undefined,
          background:
            bg.type === "gradient"
              ? compileGradientLayersCss(bg.gradients, {
                  colorA: bg.color,
                  colorB: bg.gradientTo,
                  angle: bg.gradientAngle,
                  opacity: 1,
                }) || bg.color
              : bg.color,
        }}
      >
        {(bg.type === "image" || bg.type === "gif") && bg.imageUrl && (
          <img
            src={bg.imageUrl}
            alt={bg.type === "gif" ? "Animated GIF Canvas Background" : "Canvas Background"}
            draggable={false}
            className="w-full h-full"
            style={{
              objectFit: bg.size === "contain" ? "contain" : bg.size === "auto" ? "none" : "cover",
              objectPosition: bg.position,
            }}
          />
        )}
        {bg.type === "video" && bg.videoUrl && (
          <video
            ref={!isInteractive ? bgVideoRef : undefined}
            src={bg.videoUrl}
            autoPlay={isInteractive ? true : videoPlaybackEnabled}
            loop
            preload={isInteractive || videoPlaybackEnabled ? "auto" : "metadata"}
            muted={isInteractive ? true : videoMuted}
            playsInline
            data-testid={!isInteractive ? "public-bg-video" : undefined}
            onError={(e) => {
              const mediaErr = (e.currentTarget as HTMLVideoElement).error;
              console.warn("[BackgroundVideo] Failed to load/play video:", {
                src: bg.videoUrl,
                code: mediaErr?.code,
                message: mediaErr?.message,
              });
            }}
            className="w-full h-full object-cover"
            style={{ objectPosition: bg.position }}
          />
        )}
        {bg.overlayOpacity > 0 && (
          <div
            className="absolute inset-0"
            style={{
              backgroundColor: bg.overlayColor || "#000000",
              opacity: bg.overlayOpacity,
            }}
          />
        )}
      </div>
    ) : null;

  if (!isInteractive) {
    const availW = Math.max(240, measuredHostSize.width);
    const availH = Math.max(180, measuredHostSize.height);
    const publicScale = Math.min(availW / canvasW, availH / canvasH);
    const renderedWidth = Math.round(canvasW * publicScale * 100) / 100;
    const renderedHeight = Math.round(canvasH * publicScale * 100) / 100;

    return (
      <div
        ref={publicStageHostRef}
        className="relative w-full h-full min-h-full flex-1 flex items-center justify-center overflow-hidden select-none"
        style={{ backgroundColor: bg.color || "#060608" }}
        data-testid="public-profile-viewport"
      >
        {/* Crisp full-bleed canvas background spans entire viewport without ugly dark letterbox bars */}
        {bg.visible && (
          <div className="absolute inset-0 pointer-events-none overflow-hidden">
            {renderBackgroundLayer()}
          </div>
        )}

        {/* Public Video Sound Activation / Mute Control */}
        {bg.visible && bg.type === "video" && bg.videoUrl && (
          <button
            type="button"
            onClick={() => {
              const nextMuted = !videoMuted;
              setVideoMuted(nextMuted);
              const v = bgVideoRef.current;
              if (v) {
                v.muted = nextMuted;
                if (!nextMuted) {
                  v.play().catch(() => {});
                }
              }
            }}
            data-testid="public-video-sound-toggle"
            title={videoMuted ? "Enable Video Sound" : "Mute Video Sound"}
            aria-label={videoMuted ? "Enable Video Sound" : "Mute Video Sound"}
            className="fixed top-4 right-4 z-[1000] pointer-events-auto flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-black/80 hover:bg-black/95 border border-white/15 hover:border-white/30 text-[11px] font-mono text-white transition-all cursor-pointer"
          >
            {videoMuted ? <VolumeX size={13} /> : <Volume2 size={13} />}
            <span>{videoMuted ? "Sound Off" : "Sound On"}</span>
          </button>
        )}

        <div
          className="relative z-10 shrink-0 overflow-hidden"
          style={{
            width: `${renderedWidth}px`,
            height: `${renderedHeight}px`,
          }}
          data-testid="public-profile-canvas-frame"
          data-scale={publicScale.toFixed(4)}
        >
          <div
            id="profile-builder-canvas-root"
            data-testid="builder-canvas-surface"
            data-canvas-width={canvasW}
            data-canvas-height={canvasH}
            style={{
              width: `${canvasW}px`,
              height: `${canvasH}px`,
              transform: `scale(${publicScale})`,
              transformOrigin: "top left",
              backgroundColor: "transparent",
              position: "relative",
              overflow: "hidden",
            }}
          >
            {/* Inner stage stays seamless against the full-bleed background while keeping saved coordinates */}
            <div
              className="absolute inset-0 z-10"
              data-testid="public-profile-composition"
            >
              {topLevelNodes.map((node) => (
                <div
                  key={node.id}
                  data-testid={`public-node-${node.id}`}
                  style={{
                    position: "absolute",
                    left: `${node.x}px`,
                    top: `${node.y}px`,
                    width: `${node.width}px`,
                    height: `${node.height}px`,
                    zIndex: node.zIndex,
                    opacity: node.style.opacity ?? 1,
                    transform: node.rotation ? `rotate(${node.rotation}deg)` : undefined,
                    transformOrigin: "center center",
                  }}
                >
                  {renderNodeInner(node, 1, new Set())}
                </div>
              ))}
            </div>

            {canvasOverlaySlot && (
              <div
                className="absolute left-0 right-0 bottom-6 z-[999] pointer-events-none px-6 flex justify-center"
                data-testid="canvas-embedded-controls"
              >
                <div
                  className="w-full flex items-center justify-between gap-4"
                  style={{ maxWidth: `${Math.min(Math.max(320, canvasW - 64), 1080)}px` }}
                >
                  {canvasOverlaySlot}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      id="canvas-artboard"
      onClick={(e) => {
        if (
          e.target === e.currentTarget ||
          (e.target as HTMLElement)?.dataset?.canvasBg === "true"
        ) {
          onSelectNode?.(null);
        }
      }}
      style={{
        width: `${viewportWidth}px`,
        height: `${viewportHeight}px`,
        backgroundColor: bg.color || "#060608",
      }}
      className="relative overflow-hidden select-none"
      data-testid="builder-canvas-surface"
    >
      {/* Level A: Full-Canvas Background Layer */}
      {renderBackgroundLayer()}

      {/* Optional Grid Overlay (Interactive Editor Only) */}
      {document.preferences?.showGrid && (
        <div
          className="absolute inset-0 pointer-events-none z-0 opacity-25"
          style={{
            backgroundImage:
              "linear-gradient(to right, rgba(255,255,255,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.12) 1px, transparent 1px)",
            backgroundSize: `${canvas.gridSize || 16}px ${canvas.gridSize || 16}px`,
          }}
          data-testid="canvas-grid-overlay"
        />
      )}

      {/* Extra interactive canvas overlays (snap guides, drop indicators) */}
      {children}

      {/* Top-Level Embed Containers & Root Nodes */}
      {topLevelNodes.map((node) => {
        const inner = renderNodeInner(node, 1, new Set());
        if (renderInteractiveChrome) {
          return (
            <React.Fragment key={node.id}>
              {renderInteractiveChrome(node, inner)}
            </React.Fragment>
          );
        }
        return (
          <div
            key={node.id}
            style={{
              position: "absolute",
              left: `${node.x}px`,
              top: `${node.y}px`,
              width: `${node.width}px`,
              height: `${node.height}px`,
              zIndex: node.zIndex,
              opacity: node.style.opacity ?? 1,
            }}
          >
            {inner}
          </div>
        );
      })}
    </div>
  );
};
