import { BuilderImageCrop, BuilderNode } from "./profileBuilderTypes";
import { PROFILE_BUILDER_REGISTRY, isContainerType } from "./componentRegistry";
import {
  type UnifiedBadgeConfig,
  createDefaultSocialBadgeConfig,
  normalizeLegacyBadgeItemConfig,
  normalizeNameBadgeConfig,
  normalizeProfileBadgeNodeConfig,
  normalizeSocialBadgeConfig,
} from "./unifiedBadge";

/**
 * Clamps a child node's position and dimensions strictly inside its parent's
 * local coordinate bounds `[0, parent.width] × [0, parent.height]`.
 * Preserves aspect ratio when `node.aspectRatioLocked` is enabled and parent shrinks smaller than child.
 */
export function clampNodeToParent(
  node: BuilderNode,
  parent: BuilderNode
): Pick<BuilderNode, "x" | "y" | "width" | "height"> {
  const reg = PROFILE_BUILDER_REGISTRY[node.type];
  const minW = reg?.minWidth ?? 20;
  const minH = reg?.minHeight ?? 12;

  const maxParentW = Math.max(0, parent.width);
  const maxParentH = Math.max(0, parent.height);

  let clampedW: number;
  let clampedH: number;

  if (
    node.aspectRatioLocked &&
    node.width > 0 &&
    node.height > 0 &&
    (node.width > maxParentW || node.height > maxParentH)
  ) {
    const fitRatio = Math.min(maxParentW / node.width, maxParentH / node.height);
    clampedW = Math.max(1, Math.round(node.width * fitRatio));
    clampedH = Math.max(1, Math.round(node.height * fitRatio));
  } else {
    clampedW =
      node.width > maxParentW
        ? Math.max(Math.min(minW, maxParentW), maxParentW)
        : Math.max(Math.min(minW, maxParentW), node.width);
    clampedH =
      node.height > maxParentH
        ? Math.max(Math.min(minH, maxParentH), maxParentH)
        : Math.max(Math.min(minH, maxParentH), node.height);
  }

  const maxX = Math.max(0, maxParentW - clampedW);
  const maxY = Math.max(0, maxParentH - clampedH);

  return {
    x: Math.round(Math.max(0, Math.min(maxX, node.x))),
    y: Math.round(Math.max(0, Math.min(maxY, node.y))),
    width: Math.round(clampedW),
    height: Math.round(clampedH),
  };
}

/**
 * Recursively constrains all descendants of `parentId` inside the parent's
 * current dimensions without stretching fixed-size children when the parent expands.
 */
export function constrainDescendantsToParent(
  parentId: string,
  nodes: BuilderNode[]
): BuilderNode[] {
  const map = new Map<string, BuilderNode>();
  nodes.forEach((n) => map.set(n.id, n));

  const visitChildren = (curParentId: string, visited: Set<string>) => {
    if (visited.has(curParentId)) return;
    visited.add(curParentId);
    const parent = map.get(curParentId);
    if (!parent || !isContainerType(parent.type)) return;

    for (const [id, child] of map.entries()) {
      if (child.parentId !== curParentId) continue;
      const clamped = clampNodeToParent(child, parent);
      const changed =
        clamped.x !== child.x ||
        clamped.y !== child.y ||
        clamped.width !== child.width ||
        clamped.height !== child.height;
      if (changed) {
        map.set(id, { ...child, ...clamped });
      }
      if (isContainerType(child.type)) {
        visitChildren(id, visited);
      }
    }
  };

  visitChildren(parentId, new Set());
  return nodes.map((n) => map.get(n.id) || n);
}

function scaleNumber(value: number | undefined, factor: number, min = 0): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return value;
  if (value === 0) return 0;
  return Math.max(min, Math.round(value * factor * 100) / 100);
}

function scaleInt(value: number | undefined, factor: number, min = 0): number | undefined {
  if (typeof value !== "number" || !Number.isFinite(value)) return value;
  if (value === 0) return 0;
  return Math.max(min, Math.round(value * factor));
}

function scaleStyleProps(
  style: BuilderNode["style"],
  factor: number
): BuilderNode["style"] {
  return {
    ...style,
    ...(style.padding !== undefined ? { padding: scaleInt(style.padding, factor, 0) } : {}),
    ...(style.paddingX !== undefined ? { paddingX: scaleInt(style.paddingX, factor, 0) } : {}),
    ...(style.paddingY !== undefined ? { paddingY: scaleInt(style.paddingY, factor, 0) } : {}),
    ...(style.paddingTop !== undefined ? { paddingTop: scaleInt(style.paddingTop, factor, 0) } : {}),
    ...(style.paddingRight !== undefined ? { paddingRight: scaleInt(style.paddingRight, factor, 0) } : {}),
    ...(style.paddingBottom !== undefined ? { paddingBottom: scaleInt(style.paddingBottom, factor, 0) } : {}),
    ...(style.paddingLeft !== undefined ? { paddingLeft: scaleInt(style.paddingLeft, factor, 0) } : {}),
    ...(style.gap !== undefined ? { gap: scaleInt(style.gap, factor, 0) } : {}),
    ...(style.borderRadius !== undefined
      ? { borderRadius: scaleInt(style.borderRadius, factor, 0) }
      : {}),
    ...(style.borderWidth !== undefined
      ? { borderWidth: scaleNumber(style.borderWidth, factor, 0) }
      : {}),
    ...(style.shadowBlur !== undefined ? { shadowBlur: scaleInt(style.shadowBlur, factor, 0) } : {}),
    ...(style.shadowOffsetX !== undefined
      ? { shadowOffsetX: Math.round(style.shadowOffsetX * factor) }
      : {}),
    ...(style.shadowOffsetY !== undefined
      ? { shadowOffsetY: Math.round(style.shadowOffsetY * factor) }
      : {}),
  };
}

function scaleConfigProps(
  config: BuilderNode["config"],
  factor: number,
  nodeType?: BuilderNode["type"]
): BuilderNode["config"] {
  const defaultFontByType =
    nodeType === "rpc-buttons"
      ? 10
      : nodeType === "music-display"
        ? 11
        : nodeType === "custom-component" || nodeType === "badges-group"
          ? 12
          : undefined;
  const baseFontSize = config.fontSize ?? defaultFontByType;
  const defaultIconByType =
    nodeType === "music-display"
      ? 36
      : nodeType === "heart-like"
        ? 14
        : nodeType === "view-counter"
          ? 12
          : undefined;
  const baseIconSize = config.iconSize ?? defaultIconByType;

  return {
    ...config,
    contentScale: Math.max(
      0.25,
      Math.min(8, Math.round((config.contentScale ?? 1) * factor * 1000) / 1000)
    ),
    ...(baseFontSize !== undefined ? { fontSize: scaleInt(baseFontSize, factor, 8) } : {}),
    ...(baseIconSize !== undefined ? { iconSize: scaleInt(baseIconSize, factor, 8) } : {}),
    ...(config.letterSpacing !== undefined
      ? { letterSpacing: Math.round(config.letterSpacing * factor * 100) / 100 }
      : {}),
    ...(config.maxWidth !== undefined ? { maxWidth: scaleInt(config.maxWidth, factor, 20) } : {}),
    ...(config.gallerySpacing !== undefined
      ? { gallerySpacing: scaleInt(config.gallerySpacing, factor, 0) }
      : {}),
    ...(config.separatorThickness !== undefined
      ? { separatorThickness: scaleInt(config.separatorThickness, factor, 1) }
      : {}),
    ...(config.unifiedBadge
      ? { unifiedBadge: scaleUnifiedBadgeConfig(config.unifiedBadge, factor) }
      : {}),
    ...(config.nameBadgeConfig
      ? { nameBadgeConfig: scaleUnifiedBadgeConfig(config.nameBadgeConfig, factor) }
      : {}),
    ...(config.socialBadgeConfig
      ? { socialBadgeConfig: scaleUnifiedBadgeConfig(config.socialBadgeConfig, factor) }
      : {}),
    ...(config.buttonBadgeConfig
      ? { buttonBadgeConfig: scaleUnifiedBadgeConfig(config.buttonBadgeConfig, factor) }
      : {}),
  };
}

function resizeSingleChildFromSnapshot(
  initChild: BuilderNode,
  initParent: BuilderNode,
  nextParent: BuilderNode,
  forceProportional: boolean
): BuilderNode {
  const reg = PROFILE_BUILDER_REGISTRY[initChild.type];
  const minW = reg?.minWidth ?? 16;
  const minH = reg?.minHeight ?? 12;

  const scaleX = nextParent.width / Math.max(1, initParent.width);
  const scaleY = nextParent.height / Math.max(1, initParent.height);
  const uniformScale = Math.min(scaleX, scaleY);

  const scaleMode = forceProportional
    ? "proportional"
    : initChild.responsive?.scaleMode || "fixed";

  let nextX = initChild.x;
  let nextY = initChild.y;
  let nextW = initChild.width;
  let nextH = initChild.height;
  let nextStyle = initChild.style;
  let nextConfig = initChild.config;
  let nextResp = initChild.responsive;

  if (scaleMode === "proportional") {
    nextX = Math.round(initChild.x * scaleX);
    nextY = Math.round(initChild.y * scaleY);
    if (initChild.aspectRatioLocked) {
      nextW = Math.max(minW, Math.round(initChild.width * uniformScale));
      nextH = Math.max(minH, Math.round(initChild.height * uniformScale));
    } else {
      nextW = Math.max(minW, Math.round(initChild.width * scaleX));
      nextH = Math.max(minH, Math.round(initChild.height * scaleY));
    }
    const fontScale = initChild.aspectRatioLocked ? uniformScale : Math.min(scaleX, scaleY);
    const baseStyle =
      initChild.type === "rpc-buttons" && initChild.style?.gap === undefined
        ? { ...initChild.style, gap: 6 }
        : initChild.style;
    nextStyle = scaleStyleProps(baseStyle, fontScale);
    nextConfig = scaleConfigProps(initChild.config, fontScale, initChild.type);
    if (initChild.responsive) {
      nextResp = {
        ...initChild.responsive,
        ...(initChild.responsive.paddingOverride
          ? {
              paddingOverride: {
                ...(initChild.responsive.paddingOverride.tablet !== undefined
                  ? { tablet: scaleInt(initChild.responsive.paddingOverride.tablet, fontScale, 0) }
                  : {}),
                ...(initChild.responsive.paddingOverride.mobile !== undefined
                  ? { mobile: scaleInt(initChild.responsive.paddingOverride.mobile, fontScale, 0) }
                  : {}),
              },
            }
          : {}),
        ...(initChild.responsive.fontSizeOverride
          ? {
              fontSizeOverride: {
                ...(initChild.responsive.fontSizeOverride.tablet !== undefined
                  ? { tablet: scaleInt(initChild.responsive.fontSizeOverride.tablet, fontScale, 8) }
                  : {}),
                ...(initChild.responsive.fontSizeOverride.mobile !== undefined
                  ? { mobile: scaleInt(initChild.responsive.fontSizeOverride.mobile, fontScale, 8) }
                  : {}),
              },
            }
          : {}),
      };
    }
  } else if (scaleMode === "anchor") {
    const anchors = initChild.responsive?.anchors || { left: true, top: true };
    const rightMargin = initParent.width - (initChild.x + initChild.width);
    const bottomMargin = initParent.height - (initChild.y + initChild.height);

    if (anchors.left && anchors.right) {
      nextX = initChild.x;
      nextW = Math.max(minW, Math.round(nextParent.width - initChild.x - rightMargin));
    } else if (anchors.right && !anchors.left) {
      nextW = initChild.width;
      nextX = Math.round(nextParent.width - rightMargin - nextW);
    }

    if (anchors.top && anchors.bottom) {
      nextY = initChild.y;
      nextH = Math.max(minH, Math.round(nextParent.height - initChild.y - bottomMargin));
    } else if (anchors.bottom && !anchors.top) {
      nextH = initChild.height;
      nextY = Math.round(nextParent.height - bottomMargin - nextH);
    }
  }

  const candidate: BuilderNode = {
    ...initChild,
    x: nextX,
    y: nextY,
    width: nextW,
    height: nextH,
    style: nextStyle,
    config: nextConfig,
    responsive: nextResp,
  };
  const clamped = clampNodeToParent(candidate, nextParent);
  return { ...candidate, ...clamped };
}

/**
 * Predictable, zero-drift container resize relative to `initialNodes`.
 * Respects each child's own `responsive.scaleMode` ("fixed" | "anchor" | "proportional"),
 * supports multi-level nested containers, and guarantees every descendant stays inside its parent bounds.
 */
export function applyContainerResize(
  initialNodes: BuilderNode[],
  containerId: string,
  targetRect: { x: number; y: number; width: number; height: number },
  options?: { forceProportional?: boolean; lockCustomRpcChildren?: boolean }
): BuilderNode[] {
  const initParent = initialNodes.find((n) => n.id === containerId);
  if (!initParent || initParent.width <= 0 || initParent.height <= 0) {
    return initialNodes;
  }

  const forceProportional = Boolean(
    options?.forceProportional ||
      initParent.config?.rpcContainerResizeMode === "proportional" ||
      ((initParent.type === "custom-rpc" || initParent.type === "custom-rpc-embed") &&
        initParent.config?.rpcElementsLocked)
  );

  const initMap = new Map<string, BuilderNode>();
  initialNodes.forEach((n) => initMap.set(n.id, n));

  const nextMap = new Map<string, BuilderNode>(initMap);

  const outerParent = initParent.parentId ? nextMap.get(initParent.parentId) || null : null;
  let updatedContainer: BuilderNode = {
    ...initParent,
    x: Math.round(targetRect.x),
    y: Math.round(targetRect.y),
    width: Math.round(targetRect.width),
    height: Math.round(targetRect.height),
  };
  if (outerParent) {
    const clampedOuter = clampNodeToParent(updatedContainer, outerParent);
    updatedContainer = { ...updatedContainer, ...clampedOuter };
  }
  nextMap.set(containerId, updatedContainer);

  // Breadth-first traversal ensures nested child containers (Level 2) adapt cleanly when Level 1 or 2 resizes
  const queue: string[] = [containerId];
  const visited = new Set<string>([containerId]);

  while (queue.length > 0) {
    const curPid = queue.shift()!;
    const initP = initMap.get(curPid);
    const nextP = nextMap.get(curPid);
    if (!initP || !nextP) continue;

    for (const node of initialNodes) {
      if (node.parentId !== curPid) continue;
      const isLockedFreeRpc = Boolean(
        options?.lockCustomRpcChildren &&
          (node.type === "custom-rpc" || node.type === "custom-rpc-embed")
      );
      const resizedChild = isLockedFreeRpc
        ? { ...node, ...clampNodeToParent(node, nextP) }
        : resizeSingleChildFromSnapshot(
            node,
            initP,
            nextP,
            curPid === containerId ? forceProportional : false
          );
      nextMap.set(node.id, resizedChild);
      if (!isLockedFreeRpc && isContainerType(node.type) && !visited.has(node.id)) {
        visited.add(node.id);
        queue.push(node.id);
      }
    }
  }

  return initialNodes.map((n) => nextMap.get(n.id) || n);
}

/**
 * Backward-compatible alias for proportional corner resize callers.
 */
export function applyProportionalContainerCornerScale(
  initialNodes: BuilderNode[],
  containerId: string,
  targetRect: { x: number; y: number; width: number; height: number }
): BuilderNode[] {
  return applyContainerResize(initialNodes, containerId, targetRect, {
    forceProportional: true,
  });
}

function scaleUnifiedBadgeConfig(
  ub: UnifiedBadgeConfig,
  factor: number
): UnifiedBadgeConfig {
  return {
    ...ub,
    icon: {
      ...ub.icon,
      size: scaleInt(ub.icon.size, factor, 8) ?? Math.max(8, Math.round(20 * factor)),
      width: ub.icon.width !== undefined ? scaleInt(ub.icon.width, factor, 8) : undefined,
      height: ub.icon.height !== undefined ? scaleInt(ub.icon.height, factor, 8) : undefined,
      spacing: scaleInt(ub.icon.spacing, factor, 0) ?? 0,
    },
    text: {
      ...ub.text,
      fontSize: scaleInt(ub.text.fontSize, factor, 8) ?? Math.max(8, Math.round(12 * factor)),
      letterSpacing: Math.round((ub.text.letterSpacing || 0) * factor * 100) / 100,
    },
    layout: {
      ...ub.layout,
      padding: scaleInt(ub.layout.padding, factor, 0) ?? 0,
      margin: scaleInt(ub.layout.margin, factor, 0) ?? 0,
      gap: scaleInt(ub.layout.gap, factor, 0) ?? 0,
      width: ub.layout.width !== undefined ? scaleInt(ub.layout.width, factor, 12) : undefined,
      height: ub.layout.height !== undefined ? scaleInt(ub.layout.height, factor, 12) : undefined,
    },
    border: {
      ...ub.border,
      radius:
        ub.border.radius >= 999
          ? ub.border.radius
          : (scaleInt(ub.border.radius, factor, 0) ?? ub.border.radius),
      width: scaleNumber(ub.border.width, factor, 0) ?? ub.border.width,
    },
  };
}

export type ResizeHandleDirection = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

function getDefaultBaseFontSize(type: BuilderNode["type"]): number | undefined {
  switch (type) {
    case "name-text":
      return 22;
    case "subtitle":
      return 13;
    case "description":
    case "heart-like":
    case "claim-profile":
    case "view-counter":
      return 12;
    default:
      return undefined;
  }
}

export function isCroppableImageNode(type: BuilderNode["type"]): boolean {
  return type === "image" || type === "banner-image" || type === "profile-image";
}

/**
 * Returns the active virtual image content rect in node-local coordinates.
 * If `node.config.imageCrop` is not yet set, derives it from naturalWidth/Height
 * (using cover-fit if available) or falls back to the node's own dimensions.
 */
export function getEffectiveImageCrop(node: BuilderNode): BuilderImageCrop {
  const existing = node.config.imageCrop;
  if (
    existing &&
    Number.isFinite(existing.contentWidth) &&
    existing.contentWidth > 0 &&
    Number.isFinite(existing.contentHeight) &&
    existing.contentHeight > 0
  ) {
    return {
      contentWidth: existing.contentWidth,
      contentHeight: existing.contentHeight,
      offsetX: Number.isFinite(existing.offsetX) ? existing.offsetX : 0,
      offsetY: Number.isFinite(existing.offsetY) ? existing.offsetY : 0,
      ...(existing.naturalWidth ? { naturalWidth: existing.naturalWidth } : {}),
      ...(existing.naturalHeight ? { naturalHeight: existing.naturalHeight } : {}),
      ...(existing.zoom ? { zoom: existing.zoom } : {}),
    };
  }

  const nw = existing?.naturalWidth;
  const nh = existing?.naturalHeight;
  if (nw && nh && nw > 0 && nh > 0 && node.width > 0 && node.height > 0) {
    const fit = node.config.fit || "cover";
    if (fit === "cover") {
      const s = Math.max(node.width / nw, node.height / nh);
      const cw = Math.round(nw * s);
      const ch = Math.round(nh * s);
      return {
        contentWidth: cw,
        contentHeight: ch,
        offsetX: Math.round((node.width - cw) / 2),
        offsetY: Math.round((node.height - ch) / 2),
        naturalWidth: nw,
        naturalHeight: nh,
      };
    }
  }

  return {
    contentWidth: Math.max(1, Math.round(node.width)),
    contentHeight: Math.max(1, Math.round(node.height)),
    offsetX: 0,
    offsetY: 0,
    ...(nw ? { naturalWidth: nw } : {}),
    ...(nh ? { naturalHeight: nh } : {}),
  };
}

/**
 * Universal leaf-object resize controller:
 * - Corner handles (`nw`, `ne`, `se`, `sw`): proportionally scale inner content (icon size, font size,
 *   contentScale, padding, gap, border radius, imageCrop, and badge configs) while keeping opposite corner anchored.
 * - Left/Right handles (`w`, `e`): for image nodes, non-destructively crops/reveals horizontal image content;
 *   for other leaf nodes, adjusts horizontal container width & `style.paddingX` without scaling inner content.
 * - Top/Bottom handles (`n`, `s`): for image nodes, non-destructively crops/reveals vertical image content;
 *   for other leaf nodes, adjusts vertical container height & `style.paddingY` without scaling inner content.
 */
export function applyLeafNodeResize(
  initialNode: BuilderNode,
  handle: ResizeHandleDirection,
  targetRect: { x: number; y: number; width: number; height: number }
): Partial<BuilderNode> {
  const isCorner =
    handle === "nw" || handle === "ne" || handle === "se" || handle === "sw";
  const isHorizontalSide = handle === "e" || handle === "w";
  const isVerticalSide = handle === "n" || handle === "s";
  const isImageNode = isCroppableImageNode(initialNode.type) && Boolean(initialNode.config.src);
  const preserveAspectRatio = isCroppableImageNode(initialNode.type)
    ? initialNode.aspectRatioLocked !== false
    : Boolean(initialNode.aspectRatioLocked);

  if (isImageNode && !preserveAspectRatio && (isHorizontalSide || isVerticalSide)) {
    const baseCrop = getEffectiveImageCrop(initialNode);
    const nextW = Math.max(1, Math.round(targetRect.width));
    const nextH = Math.max(1, Math.round(targetRect.height));

    if (isHorizontalSide && !preserveAspectRatio) {
      const deltaW = nextW - initialNode.width;
      const nextOffsetX =
        handle === "w"
          ? Math.min(0, Math.round(baseCrop.offsetX + deltaW))
          : Math.min(0, Math.round(baseCrop.offsetX));
      const maxAllowedW = Math.max(1, Math.round(baseCrop.contentWidth + nextOffsetX));
      const clampedW = Math.min(nextW, maxAllowedW);
      return {
        x: Math.round(targetRect.x),
        y: Math.round(targetRect.y),
        width: clampedW,
        config: {
          ...initialNode.config,
          imageCrop: {
            ...baseCrop,
            offsetX: nextOffsetX,
          },
        },
      };
    }

    const deltaH = nextH - initialNode.height;
    const nextOffsetY =
      handle === "n"
        ? Math.min(0, Math.round(baseCrop.offsetY + deltaH))
        : Math.min(0, Math.round(baseCrop.offsetY));
    const maxAllowedH = Math.max(1, Math.round(baseCrop.contentHeight + nextOffsetY));
    const clampedH = Math.min(nextH, maxAllowedH);
    return {
      x: Math.round(targetRect.x),
      y: Math.round(targetRect.y),
      height: clampedH,
      config: {
        ...initialNode.config,
        imageCrop: {
          ...baseCrop,
          offsetY: nextOffsetY,
        },
      },
    };
  }

  if (isHorizontalSide && !preserveAspectRatio) {
    const nextW = Math.round(targetRect.width);
    const deltaW = nextW - initialNode.width;
    const initPadL =
      initialNode.style.paddingLeft ??
      initialNode.style.paddingX ??
      initialNode.style.padding ??
      0;
    const initPadR =
      initialNode.style.paddingRight ??
      initialNode.style.paddingX ??
      initialNode.style.padding ??
      0;
    const nextPadL =
      handle === "w" ? Math.max(0, Math.round(initPadL + deltaW)) : initPadL;
    const nextPadR =
      handle === "e" ? Math.max(0, Math.round(initPadR + deltaW)) : initPadR;
    return {
      x: Math.round(targetRect.x),
      y: Math.round(targetRect.y),
      width: nextW,
      style: {
        ...initialNode.style,
        paddingLeft: nextPadL,
        paddingRight: nextPadR,
      },
    };
  }

  if (isVerticalSide && !preserveAspectRatio) {
    const nextH = Math.round(targetRect.height);
    const deltaH = nextH - initialNode.height;
    const initPadT =
      initialNode.style.paddingTop ??
      initialNode.style.paddingY ??
      initialNode.style.padding ??
      0;
    const initPadB =
      initialNode.style.paddingBottom ??
      initialNode.style.paddingY ??
      initialNode.style.padding ??
      0;
    const nextPadT =
      handle === "n" ? Math.max(0, Math.round(initPadT + deltaH)) : initPadT;
    const nextPadB =
      handle === "s" ? Math.max(0, Math.round(initPadB + deltaH)) : initPadB;
    return {
      x: Math.round(targetRect.x),
      y: Math.round(targetRect.y),
      height: nextH,
      style: {
        ...initialNode.style,
        paddingTop: nextPadT,
        paddingBottom: nextPadB,
      },
    };
  }

  if (!isCorner && !preserveAspectRatio) {
    return {
      x: Math.round(targetRect.x),
      y: Math.round(targetRect.y),
      width: Math.round(targetRect.width),
      height: Math.round(targetRect.height),
    };
  }

  const scaleX = targetRect.width / Math.max(1, initialNode.width);
  const scaleY = targetRect.height / Math.max(1, initialNode.height);
  const scale = isHorizontalSide
    ? scaleX
    : isVerticalSide
      ? scaleY
      : Math.abs(scaleX - 1) >= Math.abs(scaleY - 1)
        ? scaleX
        : scaleY;

  const nextStyle = scaleStyleProps(initialNode.style, scale);
  const baseFont = initialNode.config.fontSize ?? getDefaultBaseFontSize(initialNode.type);
  const scaledConfig = scaleConfigProps(
    {
      ...initialNode.config,
      ...(baseFont !== undefined ? { fontSize: baseFont } : {}),
    },
    scale,
    initialNode.type
  );

  const nextConfig: BuilderNode["config"] = {
    ...scaledConfig,
    contentScale: Math.max(
      0.25,
      Math.min(8, Math.round((initialNode.config.contentScale ?? 1) * scale * 1000) / 1000)
    ),
  };

  if (isImageNode) {
    const baseCrop = getEffectiveImageCrop(initialNode);
    nextConfig.imageCrop = {
      ...baseCrop,
      contentWidth: Math.max(1, Math.round(baseCrop.contentWidth * scale)),
      contentHeight: Math.max(1, Math.round(baseCrop.contentHeight * scale)),
      offsetX: Math.round(baseCrop.offsetX * scale),
      offsetY: Math.round(baseCrop.offsetY * scale),
    };
  }

  if (initialNode.type === "profile-badge" && !initialNode.config.unifiedBadge) {
    nextConfig.unifiedBadge = scaleUnifiedBadgeConfig(normalizeProfileBadgeNodeConfig(initialNode), scale);
  }

  if (initialNode.type === "name-text" && !initialNode.config.nameBadgeConfig) {
    const baseNameUb = normalizeNameBadgeConfig(initialNode);
    if (baseNameUb) {
      nextConfig.nameBadgeConfig = scaleUnifiedBadgeConfig(baseNameUb, scale);
    }
  }

  if (initialNode.type === "social-group") {
    if (!initialNode.config.socialBadgeConfig) {
      const firstItem = initialNode.config.socialItems?.[0];
      const baseSocialUb = firstItem ? normalizeSocialBadgeConfig(firstItem) : createDefaultSocialBadgeConfig();
      nextConfig.socialBadgeConfig = scaleUnifiedBadgeConfig(baseSocialUb, scale);
    }
    if (Array.isArray(initialNode.config.socialItems)) {
      nextConfig.socialItems = initialNode.config.socialItems.map((item) =>
        item.unifiedConfig
          ? { ...item, unifiedConfig: scaleUnifiedBadgeConfig(item.unifiedConfig, scale) }
          : item
      );
    }
  }

  if (initialNode.type === "badges-group" && Array.isArray(initialNode.config.badges)) {
    nextConfig.badges = initialNode.config.badges.map((badge) => {
      const baseUb = badge.unifiedConfig || normalizeLegacyBadgeItemConfig(badge);
      return {
        ...badge,
        unifiedConfig: scaleUnifiedBadgeConfig(baseUb, scale),
      };
    });
  }

  return {
    x: Math.round(targetRect.x),
    y: Math.round(targetRect.y),
    width: Math.round(targetRect.width),
    height: Math.round(targetRect.height),
    style: nextStyle,
    config: nextConfig,
  };
}
