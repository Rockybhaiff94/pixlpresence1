"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence } from "framer-motion";
import { AlertCircle, X } from "lucide-react";
import { io } from "socket.io-client";
import { ComponentDockViewState } from "../studio/StudioFloatingDock";
import { apiFetch, getApiBaseUrl } from "@/lib/api";
import posthog from "posthog-js";
import { useAuth } from "@/context/AuthContext";
import {
  BuilderCanvasSettings,
  BuilderComponentType,
  BuilderDeviceMode,
  BuilderHistorySnapshot,
  BuilderNode,
  BuilderPreferences,
  BuilderSaveStatus,
  ProfileBuilderDocument,
} from "./profileBuilderTypes";
import {
  MAX_HEART_COMPONENTS,
  MAX_NESTING_DEPTH,
  cloneNodeTree,
  countHeartNodes,
  createBuilderId,
  createDefaultReferenceDocument,
  createNodeFromRegistry,
  createNodeTreeFromRegistry,
  deleteNodeSubtree,
  ensureFreeTierClaimProfileNode,
  getNestingDepth,
  hydrateDocumentIdentity,
  isContainerType,
  validateProfileBuilderDocument,
  wouldCreateCycle,
} from "./componentRegistry";
import {
  BUILTIN_RPC_TEMPLATES,
  RpcVisualTemplate,
  applyRpcTemplateToEmbedNodes,
  isNodeRestrictedRpcForFree,
  isRpcChildLockedByParent,
  isRpcChildType,
  resetRpcEmbedToDefault,
  serializeRpcEmbedAsTemplate,
} from "./rpcTemplates";
import { exportProfileBuilderJson, exportProfileBuilderPng } from "./profileBuilderExport";
import { BadgePickerModal } from "./BadgePickerModal";
import { BadgeInventoryItem } from "./badgeCatalog";
import { TopToolbar } from "./TopToolbar";
import { AddElementPanel } from "./AddElementPanel";
import { ProfileCanvasWorkspace } from "./ProfileCanvasWorkspace";
import {
  BuilderSettingsModal,
  MediaSelectionMeta,
  MediaUploadModal,
  ProfileHistorySnapshotDetail,
  ProfilePreviewModal,
  ResetConfirmModal,
} from "./BuilderModals";
import { DockBridgePanel } from "./DockBridgePanel";
import { ProfileLiveActivityData } from "./ProfileBuilderRenderer";
import {
  applyContainerResize,
  clampNodeToParent,
  constrainDescendantsToParent,
} from "./boundaryConstraints";
import { SecondaryDockPanelSystem } from "./SecondaryDockPanelSystem";
import { AddElementsModal } from "./AddElementsModal";
import {
  ConnectedSocialOption,
  SocialMediaWorkflowModal,
  SocialWorkflowConfirmPayload,
} from "./SocialMediaWorkflowModal";
import { createDefaultSocialBadgeConfig } from "./unifiedBadge";
import { extractSocialHandle } from "@/components/studio/socialsEngine";
import {
  DEFAULT_SECONDARY_DOCK_STATE,
  SecondaryDockState,
} from "./secondaryDockTypes";

const DRAFT_STORAGE_KEY = "pixel_profile_builder_draft_v2";

export type GradientSurfaceTarget = "background" | "text" | "image-overlay";

interface RpcLocalHistoryState {
  snapshots: BuilderNode[][];
  index: number;
}

function collectRpcSubtreeIds(nodes: BuilderNode[], rpcId: string): Set<string> {
  const result = new Set<string>([rpcId]);
  let expanded = true;
  while (expanded) {
    expanded = false;
    for (const n of nodes) {
      if (n.parentId && result.has(n.parentId) && !result.has(n.id)) {
        result.add(n.id);
        expanded = true;
      }
    }
  }
  return result;
}

function extractRpcSubtreeSnapshot(nodes: BuilderNode[], rpcId: string): BuilderNode[] {
  const ids = collectRpcSubtreeIds(nodes, rpcId);
  return JSON.parse(
    JSON.stringify(
      nodes
        .filter((n) => ids.has(n.id))
        .sort((a, b) => a.id.localeCompare(b.id))
    )
  );
}

function buildInitialRpcHistories(nodes: BuilderNode[]): Record<string, RpcLocalHistoryState> {
  const map: Record<string, RpcLocalHistoryState> = {};
  for (const n of nodes) {
    if (n.type === "custom-rpc" || n.type === "custom-rpc-embed") {
      map[n.id] = {
        snapshots: [extractRpcSubtreeSnapshot(nodes, n.id)],
        index: 0,
      };
    }
  }
  return map;
}

interface ProfileBuilderStudioProps {
  children?: React.ReactNode; // Untouched StudioFloatingDock passed from customize page
}

export const ProfileBuilderStudio: React.FC<ProfileBuilderStudioProps> = ({ children }) => {
  const { user, profile, status: authStatus, refreshUser } = useAuth();

  // Deterministic SSR initial state; persisted/remote doc hydrated post-mount cleanly
  const [doc, setDoc] = useState<ProfileBuilderDocument>(() => createDefaultReferenceDocument());
  const [selectedId, setSelectedId] = useState<string | null>("embed-profile-root");
  const [deviceMode, setDeviceMode] = useState<BuilderDeviceMode>("desktop");
  const [zoom, setZoom] = useState<number>(0.65);

  const [saveStatus, setSaveStatus] = useState<BuilderSaveStatus>("ready");
  const [lastSavedTime, setLastSavedTime] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [hasHydrated, setHasHydrated] = useState(false);
  const [isPublishedState, setIsPublishedState] = useState(false);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [previewModalState, setPreviewModalState] = useState<{
    open: boolean;
    mode: "draft" | "history";
    snapshotDoc?: ProfileBuilderDocument;
    historyMeta?: { id: string; createdAt: string; profileVersion: number } | null;
    historyDetail?: ProfileHistorySnapshotDetail | null;
  }>({ open: false, mode: "draft" });

  const [dockNavState, setDockNavState] = useState<ComponentDockViewState>("normal");
  const [preservedDockRatio, setPreservedDockRatio] = useState<{ x: number; y: number } | null>(
    null
  );
  const studioBodyRef = useRef<HTMLDivElement>(null);
  const [secondaryDockState, setSecondaryDockState] = useState<SecondaryDockState>(
    DEFAULT_SECONDARY_DOCK_STATE
  );
  const [isAddElementsModalOpen, setIsAddElementsModalOpen] = useState(false);
  const [isSocialWorkflowOpen, setIsSocialWorkflowOpen] = useState(false);
  const [savedProfileLinks, setSavedProfileLinks] = useState<
    Array<{ id: string; label: string; url: string; icon?: string | null; color?: string | null; visibility?: boolean }>
  >([]);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [mediaModalState, setMediaModalState] = useState<{
    open: boolean;
    title: string;
    initialUrl: string;
    targetSlot?: string;
    bannerAspectRatio?: number;
    bannerTargetWidth?: number;
    bannerTargetHeight?: number;
    editBannerConfig?: { src: string; imageCrop?: import("./profileBuilderTypes").BuilderImageCrop } | null;
    onApply: (url: string, meta?: MediaSelectionMeta) => void;
  } | null>(null);
  const [badgeInventory, setBadgeInventory] = useState<BadgeInventoryItem[]>([]);
  const [storeBadgeInventory, setStoreBadgeInventory] = useState<BadgeInventoryItem[]>([]);
  const [customBadgeInventory, setCustomBadgeInventory] = useState<BadgeInventoryItem[]>([]);
  const [canUploadCustomBadges, setCanUploadCustomBadges] = useState(false);
  const [badgeInventoryLoading, setBadgeInventoryLoading] = useState(false);
  const [badgeModalState, setBadgeModalState] = useState<{
    open: boolean;
    title: string;
    mode?: "name-badge" | "decoration-badge";
    selectedBadgeId?: string | null;
    onSelect: (badge: BadgeInventoryItem) => void;
  } | null>(null);

  // Isolated state for existing protected Dock
  const [dockActiveTool, setDockActiveTool] = useState<string | null>(null);
  const [dockAddedIds, setDockAddedIds] = useState<string[]>([]);
  const [liveRpc, setLiveRpc] = useState<ProfileLiveActivityData["discordPresence"]>(null);
  const [rpcTemplates, setRpcTemplates] = useState<RpcVisualTemplate[]>(BUILTIN_RPC_TEMPLATES);

  // Undo / Redo transaction history
  const [history, setHistory] = useState<BuilderHistorySnapshot[]>(() => [
    {
      canvas: JSON.parse(JSON.stringify(doc.canvas)),
      nodes: JSON.parse(JSON.stringify(doc.nodes)),
      selectedId: "embed-profile-root",
    },
  ]);
  const [historyIdx, setHistoryIdx] = useState(0);
  const [rpcHistoryMap, setRpcHistoryMap] = useState<Record<string, RpcLocalHistoryState>>(() =>
    buildInitialRpcHistories(doc.nodes)
  );
  const [activeGradientLayerId, setActiveGradientLayerId] = useState<string | null>(null);
  const [activeGradientTarget, setActiveGradientTarget] =
    useState<GradientSurfaceTarget>("background");
  const isDirtyRef = useRef(false);
  const hasHydratedRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveSeqRef = useRef(0);
  const knownProfileVersionRef = useRef<number | undefined>(undefined);
  const isPublishedRef = useRef(false);

  const identitySeed = useMemo(
    () => ({
      displayName: profile?.displayName || user?.globalName || user?.username || null,
      username: user?.username || null,
      bio: profile?.bio || null,
      avatarUrl: profile?.avatarUrl || user?.avatar || null,
      bannerUrl: profile?.bannerUrl || user?.banner || null,
    }),
    [profile, user]
  );

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3200);
  }, []);

  // Hydrate saved draft or published profile designConfig + authenticated identity post-mount
  useEffect(() => {
    if (authStatus === "INITIALIZING") return;
    if (isDirtyRef.current && hasHydratedRef.current) return;

    const raf = window.requestAnimationFrame(() => {
      try {
        const storageKey = user?.id ? `${DRAFT_STORAGE_KEY}_${user.id}` : DRAFT_STORAGE_KEY;
        const localRaw =
          localStorage.getItem(storageKey) ||
          (!user?.id ? localStorage.getItem(DRAFT_STORAGE_KEY) : null);
        const localParsed = localRaw ? (JSON.parse(localRaw) as ProfileBuilderDocument) : null;
        const validLocal =
          localParsed && localParsed.version === "2.0" && Array.isArray(localParsed.nodes) && localParsed.canvas
            ? localParsed
            : null;

        let remoteDoc: ProfileBuilderDocument | null = null;
        let remotePublished = false;
        if (profile?.designConfig) {
          const rawCfg =
            typeof profile.designConfig === "string"
              ? JSON.parse(profile.designConfig)
              : profile.designConfig;
          remotePublished = rawCfg?.isPublished !== false && Boolean(rawCfg?.profileBuilder);
          const candidate = rawCfg?.draftProfileBuilder || rawCfg?.profileBuilder;
          if (candidate?.version === "2.0" && Array.isArray(candidate.nodes) && candidate.canvas) {
            remoteDoc = candidate as ProfileBuilderDocument;
          }
        }

        const profileVersion = (profile as { profileVersion?: unknown } | null)?.profileVersion;
        if (typeof profileVersion === "number") {
          knownProfileVersionRef.current = profileVersion;
        }
        if (remotePublished || remoteDoc?.metadata?.lastPublishedAt) {
          isPublishedRef.current = true;
          setIsPublishedState(true);
        }

        // Choose whichever document is newer between local draft and remote profile
        let chosen: ProfileBuilderDocument | null = null;
        if (validLocal && remoteDoc) {
          const localTime = Date.parse(validLocal.metadata?.updatedAt || "") || 0;
          const remoteTime = Date.parse(remoteDoc.metadata?.updatedAt || "") || 0;
          chosen = remoteTime >= localTime ? remoteDoc : validLocal;
          if (remoteDoc.metadata?.lastPublishedAt && !chosen.metadata?.lastPublishedAt) {
            chosen = {
              ...chosen,
              metadata: { ...chosen.metadata, lastPublishedAt: remoteDoc.metadata.lastPublishedAt },
            };
          }
        } else {
          chosen = remoteDoc || validLocal;
        }

        const isUserPremium = Boolean(
          user?.premiumStatus || (user?.nitroStatus ?? 0) > 0 || user?.role === "ADMIN"
        );
        const base = createDefaultReferenceDocument(identitySeed);
        const normalizedBase: ProfileBuilderDocument = chosen
          ? hydrateDocumentIdentity(
            {
              ...base,
              ...chosen,
              canvas: { ...base.canvas, ...(chosen.canvas || {}) },
              preferences: { ...base.preferences, ...(chosen.preferences || {}) },
              metadata: { ...base.metadata, ...(chosen.metadata || {}) },
            },
            identitySeed
          )
          : base;
        const normalized = ensureFreeTierClaimProfileNode(normalizedBase, isUserPremium);

        hasHydratedRef.current = true;
        setHasHydrated(true);
        setDoc(normalized);
        setHistory([
          {
            canvas: JSON.parse(JSON.stringify(normalized.canvas)),
            nodes: JSON.parse(JSON.stringify(normalized.nodes)),
            selectedId: "embed-profile-root",
          },
        ]);
        setHistoryIdx(0);
        setRpcHistoryMap(buildInitialRpcHistories(normalized.nodes));
      } catch {
        // Ignore corrupted draft and keep safe starter document
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [authStatus, identitySeed, profile, user?.id]);

  // Fetch & real-time subscribe to live Discord RPC status for Studio preview (without mutating layout coordinates)
  useEffect(() => {
    if (!user?.username) return;
    let active = true;
    const normalizePresencePayload = (raw: any): ProfileLiveActivityData["discordPresence"] => {
      if (!raw || typeof raw !== "object") return null;
      if (raw.activity && typeof raw.activity === "object") {
        return {
          ...raw.activity,
          status: raw.status || "online",
          activitySource: raw.activitySource || "discord",
          hasActivity: Boolean(raw.hasActivity && (raw.status !== "offline" || raw.activitySource === "custom")),
        };
      }
      if (raw.status === "offline" || raw.hasActivity === false) {
        return {
          status: raw.status || "offline",
          activitySource: raw.activitySource || "none",
          hasActivity: false,
          appName: null,
          details: null,
          state: null,
          largeImage: null,
          smallImage: null,
          timestamps: null,
          buttons: null,
        };
      }
      return {
        ...raw,
        smallImage: raw.smallImageEnabled === false ? null : (raw.smallImage || null),
        hasActivity: raw.hasActivity ?? Boolean(raw.appName || raw.details || raw.state),
      };
    };

    apiFetch(`/api/profile/u/${encodeURIComponent(user.username)}/presence`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (active && json?.presence) {
          setLiveRpc(normalizePresencePayload(json.presence));
        }
      })
      .catch(() => { });

    const socket = io(getApiBaseUrl(), {
      transports: ["websocket", "polling"],
      reconnectionAttempts: 10,
      reconnectionDelay: 2500,
    });
    socket.on("connect", () => {
      socket.emit("subscribe_profile", { username: user.username, discordId: user.discordId });
    });
    const onPresencePacket = (pkt: any) => {
      if (!active || !pkt) return;
      setLiveRpc(normalizePresencePayload(pkt));
    };
    const onRpcConfigPacket = (pkt: any) => {
      if (!active || !pkt) return;
      setLiveRpc((prev) => {
        if (prev?.activitySource === "discord" && prev.hasActivity) return prev;
        const btns: Array<{ label: string; url: string }> = [];
        if (pkt.button1Enabled !== false && pkt.button1Url) {
          btns.push({ label: pkt.button1Label || "View Profile", url: pkt.button1Url });
        }
        if (pkt.button2Enabled !== false && pkt.button2Url) {
          btns.push({ label: pkt.button2Label || "Get PixelsRPC", url: pkt.button2Url });
        }
        return normalizePresencePayload({
          ...pkt,
          activitySource: "custom",
          hasActivity: pkt.showProfileRpc !== false && Boolean(pkt.appName || pkt.details || pkt.state),
          buttons: btns.length > 0 ? btns : null,
        });
      });
    };
    socket.on("presence_sync", onPresencePacket);
    socket.on("presence_update", onPresencePacket);
    socket.on("rpc_update", onRpcConfigPacket);

    const pollInterval = setInterval(async () => {
      if (!socket.connected && active) {
        try {
          const res = await apiFetch(
            `/api/profile/u/${encodeURIComponent(user.username)}/presence`,
            { cache: "no-store" }
          );
          if (res.ok) {
            const json = await res.json();
            if (active && json?.presence) {
              setLiveRpc(normalizePresencePayload(json.presence));
            }
          }
        } catch {
          // ignore transient poll failure
        }
      }
    }, 6000);

    return () => {
      active = false;
      clearInterval(pollInterval);
      socket.disconnect();
    };
  }, [user?.discordId, user?.username]);

  // Load saved & global official V2 Rich Presence Visual Templates
  useEffect(() => {
    if (authStatus !== "AUTHENTICATED") return;
    let active = true;
    apiFetch("/api/rpc/templates?templateType=rpc-embed-v2", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((list) => {
        if (!active || !Array.isArray(list)) return;
        const dbTemplates: RpcVisualTemplate[] = [];
        for (const item of list) {
          try {
            const parsed = JSON.parse(item.config);
            if (parsed?.templateType !== "rpc-embed-v2") continue;
            dbTemplates.push({
              ...parsed,
              id: item.id,
              name: item.name || parsed.name,
              category: item.category || parsed.category || "Custom",
              isGlobal: Boolean(item.isGlobal),
              userId: item.userId || null,
            });
          } catch {
            // ignore invalid template json
          }
        }
        const merged = [...BUILTIN_RPC_TEMPLATES];
        for (const dbTpl of dbTemplates) {
          if (!merged.some((m) => m.id === dbTpl.id)) {
            merged.push(dbTpl);
          }
        }
        setRpcTemplates(merged);
      })
      .catch(() => { });
    return () => {
      active = false;
    };
  }, [authStatus]);

  useEffect(() => {
    if (authStatus !== "AUTHENTICATED") return;
    let active = true;
    setBadgeInventoryLoading(true);
    apiFetch("/api/account/badges")
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        if (!active || !payload || !Array.isArray(payload.badges)) return;
        setBadgeInventory(payload.badges as BadgeInventoryItem[]);
        setStoreBadgeInventory(Array.isArray(payload.storeBadges) ? (payload.storeBadges as BadgeInventoryItem[]) : []);
        setCustomBadgeInventory(Array.isArray(payload.customBadges) ? (payload.customBadges as BadgeInventoryItem[]) : []);
        setCanUploadCustomBadges(Boolean(payload.canUploadCustomBadges));
      })
      .catch(() => {})
      .finally(() => {
        if (active) setBadgeInventoryLoading(false);
      });
    apiFetch("/api/profile/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((me) => {
        if (!active || !me || !Array.isArray(me.links)) return;
        setSavedProfileLinks(me.links);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [authStatus]);

  const connectedSocialOptions: ConnectedSocialOption[] = useMemo(() => {
    const options: ConnectedSocialOption[] = [];
    if (user?.discordId) {
      const discordHandle = user.globalName || user.username || user.discordId;
      options.push({
        id: `oauth-discord-${user.discordId}`,
        platform: "discord",
        label: "Discord",
        url: `https://discord.com/users/${user.discordId}`,
        handle: discordHandle,
        sourceType: "oauth-connected",
        iconColor: "#5865F2",
      });
    }
    for (const link of savedProfileLinks) {
      if (!link || !link.url) continue;
      const plat = (link.icon || "globe").toLowerCase();
      options.push({
        id: link.id,
        platform: plat,
        label: link.label || plat,
        url: link.url,
        handle: extractSocialHandle(link.url, plat, link.label),
        sourceType: "saved-link",
        iconColor: link.color || undefined,
      });
    }
    return options;
  }, [savedProfileLinks, user]);

  const liveData: ProfileLiveActivityData = useMemo(
    () => ({
      discordId: user?.discordId || null,
      username: user?.username || null,
      displayName: profile?.displayName || user?.globalName || user?.username || null,
      bio: profile?.bio || null,
      avatarUrl: profile?.avatarUrl || null,
      bannerUrl: profile?.bannerUrl || null,
      musicUrl: profile?.musicUrl || null,
      views: profile?.views ?? 0,
      discordPresence: liveRpc,
    }),
    [liveRpc, profile, user]
  );

  const syncRpcHistoriesFromNodes = useCallback((nextNodes: BuilderNode[]) => {
    setRpcHistoryMap((prev) => {
      let changed = false;
      const nextMap: Record<string, RpcLocalHistoryState> = { ...prev };
      for (const n of nextNodes) {
        if (n.type !== "custom-rpc" && n.type !== "custom-rpc-embed") continue;
        const snap = extractRpcSubtreeSnapshot(nextNodes, n.id);
        const snapJson = JSON.stringify(snap);
        const existing = nextMap[n.id];
        if (!existing) {
          nextMap[n.id] = { snapshots: [snap], index: 0 };
          changed = true;
        } else {
          const curJson = JSON.stringify(existing.snapshots[existing.index] || []);
          if (curJson !== snapJson) {
            const sliced = [...existing.snapshots.slice(0, existing.index + 1), snap].slice(-30);
            nextMap[n.id] = { snapshots: sliced, index: sliced.length - 1 };
            changed = true;
          }
        }
      }
      return changed ? nextMap : prev;
    });
  }, []);

  const commitSnapshot = useCallback(
    (nextCanvas: BuilderCanvasSettings, nextNodes: BuilderNode[], nextSelectedId: string | null) => {
      const snap: BuilderHistorySnapshot = {
        canvas: JSON.parse(JSON.stringify(nextCanvas)),
        nodes: JSON.parse(JSON.stringify(nextNodes)),
        selectedId: nextSelectedId,
      };
      setHistory((prev) => [...prev.slice(0, historyIdx + 1), snap].slice(-40));
      setHistoryIdx((prev) => Math.min(prev + 1, 39));
      syncRpcHistoriesFromNodes(nextNodes);
      isDirtyRef.current = true;
      setIsDirty(true);
      setSaveStatus("unsaved");
    },
    [historyIdx, syncRpcHistoriesFromNodes]
  );

  const handleUndoCustomRpc = useCallback(
    (rpcId: string) => {
      const entry = rpcHistoryMap[rpcId];
      if (!entry || entry.index <= 0) return;
      const prevIdx = entry.index - 1;
      const targetSubtree: BuilderNode[] = JSON.parse(JSON.stringify(entry.snapshots[prevIdx]));
      setDoc((prev) => {
        const curSubtreeIds = collectRpcSubtreeIds(prev.nodes, rpcId);
        const existingParentId =
          prev.nodes.find((n) => n.id === rpcId)?.parentId ?? null;
        const preservedOuter = prev.nodes.filter((n) => !curSubtreeIds.has(n.id));
        const restoredSubtree = targetSubtree.map((n) =>
          n.id === rpcId ? { ...n, parentId: existingParentId } : n
        );
        return {
          ...prev,
          nodes: [...preservedOuter, ...restoredSubtree],
          metadata: { ...prev.metadata, updatedAt: new Date().toISOString() },
        };
      });
      setRpcHistoryMap((prev) => {
        const cur = prev[rpcId];
        if (!cur) return prev;
        return { ...prev, [rpcId]: { ...cur, index: prevIdx } };
      });
      setSelectedId((curSel) =>
        curSel && targetSubtree.some((n) => n.id === curSel) ? curSel : rpcId
      );
      isDirtyRef.current = true;
      setIsDirty(true);
      setSaveStatus("unsaved");
    },
    [rpcHistoryMap]
  );

  const handleRedoCustomRpc = useCallback(
    (rpcId: string) => {
      const entry = rpcHistoryMap[rpcId];
      if (!entry || entry.index >= entry.snapshots.length - 1) return;
      const nextIdx = entry.index + 1;
      const targetSubtree: BuilderNode[] = JSON.parse(JSON.stringify(entry.snapshots[nextIdx]));
      setDoc((prev) => {
        const curSubtreeIds = collectRpcSubtreeIds(prev.nodes, rpcId);
        const existingParentId =
          prev.nodes.find((n) => n.id === rpcId)?.parentId ?? null;
        const preservedOuter = prev.nodes.filter((n) => !curSubtreeIds.has(n.id));
        const restoredSubtree = targetSubtree.map((n) =>
          n.id === rpcId ? { ...n, parentId: existingParentId } : n
        );
        return {
          ...prev,
          nodes: [...preservedOuter, ...restoredSubtree],
          metadata: { ...prev.metadata, updatedAt: new Date().toISOString() },
        };
      });
      setRpcHistoryMap((prev) => {
        const cur = prev[rpcId];
        if (!cur) return prev;
        return { ...prev, [rpcId]: { ...cur, index: nextIdx } };
      });
      setSelectedId((curSel) =>
        curSel && targetSubtree.some((n) => n.id === curSel) ? curSel : rpcId
      );
      isDirtyRef.current = true;
      setIsDirty(true);
      setSaveStatus("unsaved");
    },
    [rpcHistoryMap]
  );

  const handleResetCustomRpc = useCallback(
    (rpcId: string) => {
      const res = resetRpcEmbedToDefault({ nodes: doc.nodes, embedId: rpcId });
      if (!res.ok || !res.nextNodes) {
        showToast(res.error || "Unable to reset Custom RPC.");
        return;
      }
      setDoc((prev) => ({
        ...prev,
        nodes: res.nextNodes!,
        metadata: { ...prev.metadata, updatedAt: new Date().toISOString() },
      }));
      setSelectedId(rpcId);
      commitSnapshot(doc.canvas, res.nextNodes, rpcId);
      showToast("Restored Custom RPC to default Discord layout");
    },
    [commitSnapshot, doc.canvas, doc.nodes, showToast]
  );

  const handleUndo = useCallback(() => {
    if (historyIdx <= 0) return;
    const prevIdx = historyIdx - 1;
    const snap = history[prevIdx];
    setDoc((d) => ({
      ...d,
      canvas: JSON.parse(JSON.stringify(snap.canvas)),
      nodes: JSON.parse(JSON.stringify(snap.nodes)),
    }));
    setSelectedId(snap.selectedId);
    setHistoryIdx(prevIdx);
    setSaveStatus("unsaved");
    setIsDirty(true);
  }, [history, historyIdx]);

  const handleRedo = useCallback(() => {
    if (historyIdx >= history.length - 1) return;
    const nextIdx = historyIdx + 1;
    const snap = history[nextIdx];
    setDoc((d) => ({
      ...d,
      canvas: JSON.parse(JSON.stringify(snap.canvas)),
      nodes: JSON.parse(JSON.stringify(snap.nodes)),
    }));
    setSelectedId(snap.selectedId);
    setHistoryIdx(nextIdx);
    setSaveStatus("unsaved");
    setIsDirty(true);
  }, [history, historyIdx]);

  // Global Undo/Redo keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.shiftKey) {
        e.preventDefault();
        handleUndo();
      } else if (
        (e.ctrlKey || e.metaKey) &&
        (e.key.toLowerCase() === "y" || (e.shiftKey && e.key.toLowerCase() === "z"))
      ) {
        e.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [handleRedo, handleUndo]);

  const handleUpdateCanvas = useCallback(
    (updates: Partial<BuilderCanvasSettings>) => {
      if (updates.backgroundVideo !== undefined) {
        const rawVid = updates.backgroundVideo;
        if (typeof rawVid !== "string" || /^\d+$/.test(rawVid.trim())) {
          console.warn("[VideoGuard] Rejected invalid numeric backgroundVideo update:", rawVid);
          return;
        }
      }
      setDoc((prev) => {
        const nextCanvas = { ...prev.canvas, ...updates };
        const hasBgUpdate =
          updates.backgroundType !== undefined ||
          updates.backgroundColor !== undefined ||
          updates.backgroundGradientTo !== undefined ||
          updates.backgroundGradientAngle !== undefined ||
          updates.backgroundGradients !== undefined ||
          updates.backgroundImage !== undefined ||
          updates.backgroundVideo !== undefined ||
          updates.backgroundPosition !== undefined ||
          updates.backgroundSize !== undefined ||
          updates.backgroundOpacity !== undefined ||
          updates.backgroundBlur !== undefined ||
          updates.overlayOpacity !== undefined;

        const nextNodes = hasBgUpdate
          ? prev.nodes.map((n) => {
            if (n.type !== "background") return n;
            return {
              ...n,
              config: {
                ...n.config,
                ...(updates.backgroundType !== undefined ? { bgType: updates.backgroundType } : {}),
                ...(updates.backgroundColor !== undefined ? { bgColor: updates.backgroundColor } : {}),
                ...(updates.backgroundGradientTo !== undefined ? { bgGradientTo: updates.backgroundGradientTo } : {}),
                ...(updates.backgroundGradientAngle !== undefined ? { bgGradientAngle: updates.backgroundGradientAngle } : {}),
                ...(updates.backgroundGradients !== undefined ? { bgGradients: updates.backgroundGradients } : {}),
                ...(updates.backgroundImage !== undefined ? { bgImageUrl: updates.backgroundImage } : {}),
                ...(updates.backgroundVideo !== undefined ? { bgVideoUrl: updates.backgroundVideo } : {}),
                ...(updates.backgroundPosition !== undefined ? { bgPosition: updates.backgroundPosition } : {}),
                ...(updates.backgroundSize !== undefined ? { bgSize: updates.backgroundSize } : {}),
                ...(updates.overlayOpacity !== undefined ? { bgOverlayOpacity: updates.overlayOpacity } : {}),
              },
              style: {
                ...n.style,
                ...(updates.backgroundOpacity !== undefined ? { opacity: updates.backgroundOpacity } : {}),
                ...(updates.backgroundBlur !== undefined ? { blur: updates.backgroundBlur } : {}),
              },
            };
          })
          : prev.nodes;

        commitSnapshot(nextCanvas, nextNodes, selectedId);
        return {
          ...prev,
          canvas: nextCanvas,
          nodes: nextNodes,
          metadata: { ...prev.metadata, updatedAt: new Date().toISOString() },
        };
      });
    },
    [commitSnapshot, selectedId]
  );

  const handleUpdatePreferences = useCallback((updates: Partial<BuilderPreferences>) => {
    setDoc((prev) => ({
      ...prev,
      preferences: { ...prev.preferences, ...updates },
    }));
  }, []);

  const isAdmin = Boolean(
    user?.role === "ADMIN" || user?.id === "cmw4fbemh0000a1sa2h3h5zzk"
  );
  const isPremium = Boolean(
    user?.premiumStatus || (user?.nitroStatus ?? 0) > 0 || isAdmin
  );

  const reportRestrictedFeature = useCallback(
    (msg: string) => {
      setErrorBanner(msg);
      showToast(msg);
      setTimeout(() => setErrorBanner(null), 4500);
    },
    [showToast]
  );

  const handleUpdateNode = useCallback(
    (id: string, updates: Partial<BuilderNode>, options?: { skipHistory?: boolean }) => {
      const currentTarget = doc.nodes.find((n) => n.id === id);
      if (currentTarget && !isPremium) {
        if (isNodeRestrictedRpcForFree(currentTarget, doc.nodes, isPremium)) {
          reportRestrictedFeature(
            "Customizing child elements inside Custom RPC Embed requires Premium."
          );
          return;
        }
        if (
          (currentTarget.type === "custom-rpc" || currentTarget.type === "custom-rpc-embed") &&
          (updates.rotation !== undefined || updates.style !== undefined)
        ) {
          reportRestrictedFeature(
            "Customizing the background or rotation of Custom RPC requires Premium."
          );
          return;
        }
      }
      if (currentTarget && isRpcChildLockedByParent(currentTarget, doc.nodes)) {
        showToast("All Custom RPC elements are locked. Disable Lock All Elements to edit individual elements.");
        return;
      }
      setDoc((prev) => {
        const target = prev.nodes.find((n) => n.id === id);
        if (!target) return prev;

        let merged: BuilderNode = { ...target, ...updates };
        if (merged.parentId) {
          const parent = prev.nodes.find((n) => n.id === merged.parentId);
          if (parent) {
            const clamped = clampNodeToParent(merged, parent);
            merged = { ...merged, ...clamped };
          }
        }

        let nextNodes: BuilderNode[];
        if (
          isContainerType(merged.type) &&
          (updates.width !== undefined || updates.height !== undefined)
        ) {
          const baseReplaced = prev.nodes.map((n) => (n.id === id ? { ...merged, width: target.width, height: target.height } : n));
          nextNodes = applyContainerResize(baseReplaced, id, {
            x: merged.x,
            y: merged.y,
            width: merged.width,
            height: merged.height,
          }, {
            lockCustomRpcChildren: !isPremium,
          });
        } else {
          nextNodes = prev.nodes.map((n) => (n.id === id ? merged : n));
        }

        if (!options?.skipHistory) {
          commitSnapshot(prev.canvas, nextNodes, selectedId);
        }
        return {
          ...prev,
          nodes: nextNodes,
          metadata: { ...prev.metadata, updatedAt: new Date().toISOString() },
        };
      });
    },
    [commitSnapshot, doc.nodes, isPremium, reportRestrictedFeature, selectedId]
  );

  const handleCommitHistory = useCallback(() => {
    commitSnapshot(doc.canvas, doc.nodes, selectedId);
  }, [commitSnapshot, doc.canvas, doc.nodes, selectedId]);

  const handleReplaceNodes = useCallback(
    (nextNodes: BuilderNode[], options?: { skipHistory?: boolean }) => {
      setDoc((prev) => {
        if (!options?.skipHistory) {
          commitSnapshot(prev.canvas, nextNodes, selectedId);
        }
        return {
          ...prev,
          nodes: nextNodes,
          metadata: { ...prev.metadata, updatedAt: new Date().toISOString() },
        };
      });
    },
    [commitSnapshot, doc.nodes, isPremium, reportRestrictedFeature, selectedId]
  );

  const resolveInsertParent = useCallback(
    (type: BuilderComponentType, explicitParentId?: string | null): { parentId: string | null; error?: string } => {
      if (type === "embed" || type === "background") {
        return { parentId: null };
      }

      if (explicitParentId !== undefined) {
        if (explicitParentId === null) return { parentId: null };
        const explicitNode = doc.nodes.find((n) => n.id === explicitParentId);
        if (!explicitNode || !isContainerType(explicitNode.type)) {
          return { parentId: null, error: "Selected drop target is not a container." };
        }
        if (
          (type === "custom-rpc" || type === "custom-rpc-embed") &&
          (explicitNode.type === "custom-rpc" || explicitNode.type === "custom-rpc-embed")
        ) {
          return { parentId: explicitNode.parentId };
        }
        if (getNestingDepth(explicitParentId, doc.nodes) >= MAX_NESTING_DEPTH) {
          return {
            parentId: null,
            error: `Nesting depth limit (${MAX_NESTING_DEPTH}) reached.`,
          };
        }
        return { parentId: explicitParentId };
      }

      const selectedNode = selectedId ? doc.nodes.find((n) => n.id === selectedId) : null;
      if (selectedNode && isContainerType(selectedNode.type)) {
        if (
          (type === "custom-rpc" || type === "custom-rpc-embed") &&
          (selectedNode.type === "custom-rpc" || selectedNode.type === "custom-rpc-embed")
        ) {
          return { parentId: selectedNode.parentId };
        }
        if (getNestingDepth(selectedNode.id, doc.nodes) >= MAX_NESTING_DEPTH) {
          return {
            parentId: selectedNode.parentId,
            error: `Maximum nesting depth (${MAX_NESTING_DEPTH}) reached.`,
          };
        }
        return { parentId: selectedNode.id };
      }

      if (selectedNode?.parentId && doc.preferences.defaultInsertTarget !== "canvas") {
        const parentOfSel = doc.nodes.find((n) => n.id === selectedNode.parentId);
        if (
          (type === "custom-rpc" || type === "custom-rpc-embed") &&
          parentOfSel &&
          (parentOfSel.type === "custom-rpc" || parentOfSel.type === "custom-rpc-embed")
        ) {
          return { parentId: parentOfSel.parentId };
        }
        return { parentId: selectedNode.parentId };
      }

      if (doc.preferences.defaultInsertTarget === "canvas" && type !== "nested-embed") {
        return { parentId: null };
      }

      const primaryEmbed = doc.nodes.find((n) => n.type === "embed" && n.parentId === null);
      if (primaryEmbed) return { parentId: primaryEmbed.id };

      if (type === "nested-embed") {
        return { parentId: null, error: "Create or select a parent Embed before inserting a Nested Embed." };
      }
      return { parentId: null };
    },
    [doc.nodes, doc.preferences.defaultInsertTarget, selectedId]
  );

  const insertComponent = useCallback(
    (
      type: BuilderComponentType,
      explicitParentId?: string | null,
      x?: number,
      y?: number,
      extra?: Partial<BuilderNode>
    ): string | null => {
      if (!isPremium && isRpcChildType(type)) {
        reportRestrictedFeature(
          "Adding custom Rich Presence child elements requires a Premium subscription."
        );
        return null;
      }

      if (type === "social-group" && !extra) {
        setIsAddElementsModalOpen(false);
        setIsSocialWorkflowOpen(true);
        return null;
      }

      if (!isPremium && type === "claim-profile") {
        const msg = "Claim Your Profile is locked on the Free plan. Upgrade to Premium to add or remove Claim buttons.";
        setErrorBanner(msg);
        showToast(msg);
        setTimeout(() => setErrorBanner(null), 4500);
        return null;
      }

      if (!isAdmin && type === "view-counter" && doc.nodes.some((n) => n.type === "view-counter")) {
        const msg = "Only one Profile View Counter is permitted per profile.";
        showToast(msg);
        return null;
      }

      if (!isPremium && type === "heart-like" && countHeartNodes(doc.nodes) >= 5) {
        const msg = "Free plan limit reached! You can add up to 5 Like Buttons to your profile. Upgrade to Premium to unlock additional customization.";
        setErrorBanner(msg);
        showToast(msg);
        setTimeout(() => setErrorBanner(null), 4500);
        return null;
      }

      const target = resolveInsertParent(type, explicitParentId);
      if (target.error) {
        setErrorBanner(target.error);
        setTimeout(() => setErrorBanner(null), 4000);
        if (explicitParentId !== undefined) return null;
      }

      if (target.parentId) {
        const targetContainer = doc.nodes.find((n) => n.id === target.parentId);
        if (
          !isPremium &&
          (targetContainer?.type === "custom-rpc" || targetContainer?.type === "custom-rpc-embed")
        ) {
          reportRestrictedFeature(
            "Adding or customizing elements inside Custom RPC requires Premium."
          );
          return null;
        }
      }

      const { rootNode: created, childNodes } = createNodeTreeFromRegistry(type, {
        parentId: target.parentId,
        nodes: doc.nodes,
        canvas: doc.canvas,
        x,
        y,
        seed: {
          displayName: liveData.displayName,
          username: liveData.username,
          bio: liveData.bio,
          avatarUrl: liveData.avatarUrl,
          bannerUrl: liveData.bannerUrl,
          appName: liveData.discordPresence?.appName,
          details: liveData.discordPresence?.details,
          state: liveData.discordPresence?.state,
        },
      });
      const finalNode: BuilderNode = extra ? { ...created, ...extra } : created;

      const nextNodes = [...doc.nodes, finalNode, ...childNodes];
      setDoc((prev) => ({
        ...prev,
        nodes: nextNodes,
        metadata: { ...prev.metadata, updatedAt: new Date().toISOString() },
      }));
      setSelectedId(finalNode.id);
      commitSnapshot(doc.canvas, nextNodes, finalNode.id);
      return finalNode.id;
    },
    [commitSnapshot, doc.canvas, doc.nodes, isPremium, liveData, reportRestrictedFeature, resolveInsertParent, showToast]
  );

  const handleDuplicateNode = useCallback(
    (id: string) => {
      const source = doc.nodes.find((n) => n.id === id);
      if (!isPremium && source && isNodeRestrictedRpcForFree(source, doc.nodes, isPremium)) {
        reportRestrictedFeature(
          "Duplicating Rich Presence child elements requires a Premium account."
        );
        return;
      }
      if (source && isRpcChildLockedByParent(source, doc.nodes)) {
        showToast("All Custom RPC elements are locked. Disable Lock All Elements to duplicate elements.");
        return;
      }
      if (!isAdmin && source?.type === "view-counter") {
        showToast("The Profile View Counter cannot be duplicated.");
        return;
      }
      if (!isPremium && source?.type === "claim-profile") {
        const msg = "Claim Your Profile cannot be duplicated on the Free plan. Upgrade to Premium to unlock.";
        setErrorBanner(msg);
        showToast(msg);
        setTimeout(() => setErrorBanner(null), 4500);
        return;
      }
      const { nextNodes, clonedRootId } = cloneNodeTree(id, doc.nodes);
      if (!clonedRootId) return;
      if (!isPremium && countHeartNodes(nextNodes) > MAX_HEART_COMPONENTS) {
        const msg = "Free plan limit reached! You can add up to 5 Like Buttons to your profile. Upgrade to Premium to unlock additional customization.";
        setErrorBanner(msg);
        showToast(msg);
        setTimeout(() => setErrorBanner(null), 4500);
        return;
      }
      setDoc((prev) => ({ ...prev, nodes: nextNodes }));
      setSelectedId(clonedRootId);
      commitSnapshot(doc.canvas, nextNodes, clonedRootId);
    },
    [commitSnapshot, doc.canvas, doc.nodes, isPremium, reportRestrictedFeature, showToast]
  );

  const docRef = useRef(doc);
  docRef.current = doc;
  const insertComponentRef = useRef(insertComponent);
  insertComponentRef.current = insertComponent;

  const handleDeleteNode = useCallback(
    (id: string) => {
      const target = doc.nodes.find((n) => n.id === id);
      if (!target || target.type === "background") return;
      if (!isPremium && isNodeRestrictedRpcForFree(target, doc.nodes, isPremium)) {
        reportRestrictedFeature(
          "Removing internal Rich Presence child elements requires Premium."
        );
        return;
      }
      if (isRpcChildLockedByParent(target, doc.nodes)) {
        showToast("All Custom RPC elements are locked. Disable Lock All Elements to delete elements.");
        return;
      }
      if (target.locked) {
        showToast("Unlock component before deleting.");
        return;
      }
      const nextNodes = deleteNodeSubtree(id, doc.nodes);
      if (
        !isAdmin &&
        doc.nodes.some((n) => n.type === "view-counter") &&
        !nextNodes.some((n) => n.type === "view-counter")
      ) {
        const msg = "The Profile View Counter is a mandatory system component and cannot be removed.";
        setErrorBanner(msg);
        showToast(msg);
        setTimeout(() => setErrorBanner(null), 4500);
        return;
      }
      if (
        !isPremium &&
        doc.nodes.some((n) => n.type === "claim-profile") &&
        !nextNodes.some((n) => n.type === "claim-profile")
      ) {
        const msg =
          "Removing the Claim Your Profile button requires Premium. Upgrade to Premium to remove promotional branding.";
        setErrorBanner(msg);
        showToast(msg);
        setTimeout(() => setErrorBanner(null), 4500);
        return;
      }
      if (
        !isPremium &&
        (target.id === "node-default-heart-like" ||
          (doc.nodes.some((n) => n.type === "heart-like") && countHeartNodes(nextNodes) < 1))
      ) {
        const msg =
          "The default Like Button cannot be deleted on the Free plan. Upgrade to Premium to remove it.";
        setErrorBanner(msg);
        showToast(msg);
        setTimeout(() => setErrorBanner(null), 4500);
        return;
      }
      const nextSelected = selectedId === id || !nextNodes.some((n) => n.id === selectedId)
        ? null
        : selectedId;
      setDoc((prev) => ({
        ...prev,
        nodes: nextNodes,
        metadata: { ...prev.metadata, defaultElementsInitialized: true },
      }));
      setSelectedId(nextSelected);
      commitSnapshot(doc.canvas, nextNodes, nextSelected);
      if (isContainerType(target.type)) {
        showToast(`Deleted "${target.name}" and its nested children (Ctrl+Z to undo).`);
      }
    },
    [commitSnapshot, doc.canvas, doc.nodes, isPremium, selectedId, showToast]
  );

  const handleToggleLock = useCallback(
    (id: string) => {
      const target = doc.nodes.find((n) => n.id === id);
      if (!target) return;
      handleUpdateNode(id, { locked: !target.locked });
    },
    [doc.nodes, handleUpdateNode]
  );

  const handleToggleVisibility = useCallback(
    (id: string) => {
      const target = doc.nodes.find((n) => n.id === id);
      if (!target) return;
      if (!isPremium && target.type === "claim-profile" && target.visible) {
        const msg = "Hiding the Claim Your Profile button requires Premium.";
        setErrorBanner(msg);
        showToast(msg);
        setTimeout(() => setErrorBanner(null), 4500);
        return;
      }
      handleUpdateNode(id, { visible: !target.visible });
    },
    [doc.nodes, handleUpdateNode, isPremium, showToast]
  );

  const handleAlignNode = useCallback(
    (id: string, alignment: "left" | "center-h" | "right" | "top" | "center-v" | "bottom") => {
      const node = doc.nodes.find((n) => n.id === id);
      if (!node || node.locked) return;
      const parent = node.parentId ? doc.nodes.find((p) => p.id === node.parentId) : null;
      const scopeW = parent ? parent.width : doc.canvas.width;
      const scopeH = parent ? parent.height : doc.canvas.height;
      let nextX = node.x;
      let nextY = node.y;
      if (alignment === "left") nextX = 0;
      if (alignment === "center-h") nextX = Math.round((scopeW - node.width) / 2);
      if (alignment === "right") nextX = scopeW - node.width;
      if (alignment === "top") nextY = 0;
      if (alignment === "center-v") nextY = Math.round((scopeH - node.height) / 2);
      if (alignment === "bottom") nextY = scopeH - node.height;
      handleUpdateNode(id, { x: nextX, y: nextY });
    },
    [doc.canvas.height, doc.canvas.width, doc.nodes, handleUpdateNode]
  );

  const handleReorderNode = useCallback(
    (id: string, direction: "top" | "up" | "down" | "bottom") => {
      const target = doc.nodes.find((n) => n.id === id);
      if (!target || target.type === "background") return;
      const sibs = doc.nodes
        .filter((n) => (n.parentId || null) === (target.parentId || null) && n.type !== "background")
        .sort((a, b) => a.zIndex - b.zIndex);
      const idx = sibs.findIndex((s) => s.id === id);
      if (idx === -1) return;
      const reordered = [...sibs];
      const [item] = reordered.splice(idx, 1);
      if (direction === "top") reordered.push(item);
      else if (direction === "bottom") reordered.unshift(item);
      else if (direction === "up") reordered.splice(Math.min(reordered.length, idx + 1), 0, item);
      else reordered.splice(Math.max(0, idx - 1), 0, item);

      const zMap = new Map<string, number>();
      reordered.forEach((n, i) => zMap.set(n.id, i + 1));
      const nextNodes = doc.nodes.map((n) => {
        if (n.type === "background") return { ...n, zIndex: 0 };
        return zMap.has(n.id) ? { ...n, zIndex: zMap.get(n.id)! } : n;
      });
      setDoc((prev) => ({ ...prev, nodes: nextNodes }));
      commitSnapshot(doc.canvas, nextNodes, selectedId);
    },
    [commitSnapshot, doc.canvas, doc.nodes, selectedId]
  );

  const handleMoveLayerRelative = useCallback(
    (
      draggedId: string,
      targetId: string,
      position: "before" | "after" | "inside"
    ): { ok: boolean; error?: string } => {
      const dragged = doc.nodes.find((n) => n.id === draggedId);
      const target = doc.nodes.find((n) => n.id === targetId);
      if (!dragged || !target || dragged.id === target.id) {
        return { ok: false };
      }
      if (dragged.type === "background" || target.type === "background") {
        return { ok: false, error: "Background layer cannot be reordered." };
      }
      if (!isPremium && isNodeRestrictedRpcForFree(dragged, doc.nodes, isPremium)) {
        return { ok: false, error: "Reordering Rich Presence child elements requires Premium." };
      }
      if (isRpcChildLockedByParent(dragged, doc.nodes)) {
        return { ok: false, error: "All Custom RPC elements are locked. Disable Lock All Elements first." };
      }

      const newParentId = position === "inside" ? target.id : target.parentId || null;

      if (newParentId) {
        const targetContainer = doc.nodes.find((n) => n.id === newParentId);
        if (!targetContainer || !isContainerType(targetContainer.type)) {
          return { ok: false, error: "Destination cannot contain child elements." };
        }
        if (
          !isPremium &&
          (targetContainer.type === "custom-rpc" || targetContainer.type === "custom-rpc-embed")
        ) {
          return { ok: false, error: "Moving elements into Custom RPC requires Premium." };
        }
        if (
          (dragged.type === "custom-rpc" || dragged.type === "custom-rpc-embed") &&
          (targetContainer.type === "custom-rpc" || targetContainer.type === "custom-rpc-embed")
        ) {
          return { ok: false, error: "Custom RPC cannot be nested inside another Custom RPC." };
        }
        if (wouldCreateCycle(dragged.id, newParentId, doc.nodes)) {
          return { ok: false, error: "Invalid circular drop: parent cannot move into descendant." };
        }
        if (getNestingDepth(newParentId, doc.nodes) + 1 > MAX_NESTING_DEPTH) {
          return { ok: false, error: `Exceeds max nesting depth (${MAX_NESTING_DEPTH}).` };
        }
      }

      const parentChanged = (dragged.parentId || null) !== newParentId;
      let updatedDragged: BuilderNode = parentChanged
        ? {
          ...dragged,
          parentId: newParentId,
          x: newParentId ? 20 : 120,
          y: newParentId ? 20 : 120,
        }
        : dragged;
      if (parentChanged && newParentId) {
        const destContainer = doc.nodes.find((n) => n.id === newParentId);
        if (destContainer) {
          updatedDragged = { ...updatedDragged, ...clampNodeToParent(updatedDragged, destContainer) };
        }
      }

      // Sort destination non-background siblings frontmost-first (descending zIndex) matching Layers tree UI
      const destSiblings = doc.nodes
        .filter(
          (n) =>
            n.id !== dragged.id &&
            n.type !== "background" &&
            (n.parentId || null) === newParentId
        )
        .sort((a, b) => b.zIndex - a.zIndex);

      if (position === "inside") {
        destSiblings.unshift(updatedDragged);
      } else {
        const targetIdx = destSiblings.findIndex((n) => n.id === target.id);
        if (targetIdx === -1) {
          destSiblings.unshift(updatedDragged);
        } else {
          const insertIdx = position === "before" ? targetIdx : targetIdx + 1;
          destSiblings.splice(insertIdx, 0, updatedDragged);
        }
      }

      const zMap = new Map<string, number>();
      const total = destSiblings.length;
      destSiblings.forEach((n, idx) => zMap.set(n.id, total - idx));

      const nextNodes = doc.nodes.map((n) => {
        if (n.type === "background") return { ...n, zIndex: 0 };
        if (n.id === dragged.id) {
          return { ...updatedDragged, zIndex: zMap.get(n.id) ?? n.zIndex };
        }
        return zMap.has(n.id) ? { ...n, zIndex: zMap.get(n.id)! } : n;
      });

      setDoc((prev) => ({
        ...prev,
        nodes: nextNodes,
        metadata: { ...prev.metadata, updatedAt: new Date().toISOString() },
      }));
      commitSnapshot(doc.canvas, nextNodes, selectedId);
      return { ok: true };
    },
    [commitSnapshot, doc.canvas, doc.nodes, selectedId]
  );

  const handleAddIndependentElement = useCallback(
    (type: BuilderComponentType) => {
      const createdId = insertComponent(type, null);
      if (!createdId) return;
      setIsAddElementsModalOpen(false);
      setSecondaryDockState((prev) => ({
        ...prev,
        isPanelOpen: true,
        activeSection: "properties",
      }));
    },
    [insertComponent]
  );

  const handleApplyRpcTemplate = useCallback(
    (embedId: string, template: RpcVisualTemplate) => {
      const result = applyRpcTemplateToEmbedNodes({
        nodes: doc.nodes,
        embedId,
        template,
        isPremiumOrAdmin: isPremium,
      });
      if (!result.ok || !result.nextNodes) {
        reportRestrictedFeature(result.error || "Unable to apply template.");
        return;
      }
      setDoc((prev) => ({
        ...prev,
        nodes: result.nextNodes!,
        metadata: { ...prev.metadata, updatedAt: new Date().toISOString() },
      }));
      setSelectedId(embedId);
      commitSnapshot(doc.canvas, result.nextNodes, embedId);
      showToast(`Applied Rich Presence template "${template.name}"`);
    },
    [commitSnapshot, doc.canvas, doc.nodes, isPremium, reportRestrictedFeature, showToast]
  );

  const handleSaveRpcTemplate = useCallback(
    async (payload: {
      embedId: string;
      name: string;
      category: string;
      description?: string;
      isGlobal?: boolean;
      isPremiumRequired?: boolean;
    }): Promise<boolean> => {
      if (!isPremium) {
        reportRestrictedFeature("Saving custom Rich Presence themes requires Premium.");
        return false;
      }
      const embedNode = doc.nodes.find(
        (n) =>
          n.id === payload.embedId &&
          (n.type === "custom-rpc" || n.type === "custom-rpc-embed")
      );
      if (!embedNode) return false;
      const serialized = serializeRpcEmbedAsTemplate({
        embedNode,
        nodes: doc.nodes,
        name: payload.name,
        category: payload.category,
        description: payload.description,
        isGlobal: isAdmin ? Boolean(payload.isGlobal) : false,
        isPremiumRequired: payload.isPremiumRequired ?? true,
      });
      try {
        const res = await apiFetch("/api/rpc/templates", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: serialized.name,
            category: serialized.category,
            isGlobal: serialized.isGlobal,
            config: {
              ...serialized,
              templateType: "rpc-embed-v2",
            },
          }),
        });
        const saved = await res.json().catch(() => ({}));
        if (!res.ok) {
          reportRestrictedFeature(saved?.error || "Failed to save template.");
          return false;
        }
        const savedTpl: RpcVisualTemplate = {
          ...serialized,
          id: saved.id || serialized.id,
          userId: saved.userId || user?.id || null,
          isGlobal: Boolean(saved.isGlobal),
        };
        setRpcTemplates((prev) => [savedTpl, ...prev]);
        showToast(
          savedTpl.isGlobal
            ? `Published global official template "${savedTpl.name}"`
            : `Saved template "${savedTpl.name}"`
        );
        return true;
      } catch {
        reportRestrictedFeature("Failed to save Rich Presence template.");
        return false;
      }
    },
    [doc.nodes, isAdmin, isPremium, reportRestrictedFeature, showToast, user?.id]
  );

  const handleDeleteRpcTemplate = useCallback(
    async (templateId: string) => {
      try {
        const res = await apiFetch(`/api/rpc/templates/${encodeURIComponent(templateId)}`, {
          method: "DELETE",
        });
        if (!res.ok) {
          const payload = await res.json().catch(() => ({}));
          reportRestrictedFeature(payload?.error || "Cannot delete template.");
          return;
        }
        setRpcTemplates((prev) => prev.filter((t) => t.id !== templateId));
        showToast("Removed Rich Presence template.");
      } catch {
        reportRestrictedFeature("Failed to remove template.");
      }
    },
    [reportRestrictedFeature, showToast]
  );

  const handleReparentNode = useCallback(
    (nodeId: string, newParentId: string | null): { ok: boolean; error?: string } => {
      const node = doc.nodes.find((n) => n.id === nodeId);
      if (!node || node.type === "background") {
        return { ok: false, error: "This item cannot be reparented." };
      }
      if (!isPremium && isNodeRestrictedRpcForFree(node, doc.nodes, isPremium)) {
        return { ok: false, error: "Customizing Rich Presence children requires Premium." };
      }
      if (isRpcChildLockedByParent(node, doc.nodes)) {
        return { ok: false, error: "All Custom RPC elements are locked. Disable Lock All Elements first." };
      }
      if (newParentId) {
        const targetParent = doc.nodes.find((n) => n.id === newParentId);
        if (!targetParent || !isContainerType(targetParent.type)) {
          return { ok: false, error: "Destination cannot contain child elements." };
        }
        if (
          !isPremium &&
          (targetParent.type === "custom-rpc" || targetParent.type === "custom-rpc-embed")
        ) {
          return { ok: false, error: "Adding elements to Custom RPC requires Premium." };
        }
        if (
          (node.type === "custom-rpc" || node.type === "custom-rpc-embed") &&
          (targetParent.type === "custom-rpc" || targetParent.type === "custom-rpc-embed")
        ) {
          return { ok: false, error: "Custom RPC cannot be nested inside another Custom RPC." };
        }
        if (wouldCreateCycle(nodeId, newParentId, doc.nodes)) {
          return { ok: false, error: "Invalid circular drop: parent cannot move into descendant." };
        }
        if (getNestingDepth(newParentId, doc.nodes) + 1 > MAX_NESTING_DEPTH) {
          return { ok: false, error: `Exceeds max nesting depth (${MAX_NESTING_DEPTH}).` };
        }
      }
      const nextSibs = doc.nodes.filter((n) => (n.parentId || null) === newParentId).length;
      const targetContainer = newParentId ? doc.nodes.find((n) => n.id === newParentId) : null;
      const nextNodes = doc.nodes.map((n) => {
        if (n.id !== nodeId) return n;
        const candidate: BuilderNode = {
          ...n,
          parentId: newParentId,
          x: newParentId ? 20 : 120,
          y: newParentId ? 20 : 120,
          zIndex: nextSibs + 1,
        };
        if (targetContainer) {
          return { ...candidate, ...clampNodeToParent(candidate, targetContainer) };
        }
        return candidate;
      });
      setDoc((prev) => ({ ...prev, nodes: nextNodes }));
      commitSnapshot(doc.canvas, nextNodes, selectedId);
      return { ok: true };
    },
    [commitSnapshot, doc.canvas, doc.nodes, selectedId]
  );

  // Build backend-compatible designConfig payload wrapping V2 Profile Builder Document
  const buildDesignConfigPayload = (currentDoc: ProfileBuilderDocument, isPublished: boolean) => {
    const embeds = currentDoc.nodes
      .filter((n) => n.type === "embed" || n.type === "nested-embed")
      .map((em) => ({
        id: em.id,
        name: em.name,
        isPrimary: em.parentId === null,
        transform: {
          x: em.x,
          y: em.y,
          width: em.width,
          height: em.height,
          rotation: em.rotation || 0,
          zIndex: em.zIndex,
        },
      }));

    return {
      isPublished,
      layout: {
        maxWidth: embeds[0]?.transform.width || 720,
        padding: 24,
        gap: 16,
      },
      background: {
        type: currentDoc.canvas.backgroundType,
        color: currentDoc.canvas.backgroundColor,
        imageUrl: currentDoc.canvas.backgroundImage,
      },
      canvas: {
        embeds,
        elements: [],
      },
      draftProfileBuilder: currentDoc,
      ...(isPublished ? { profileBuilder: currentDoc } : {}),
    };
  };

  // Extract authoritative Profile fields from Builder document so Profile table & public renderer stay in sync
  const extractProfileFieldsFromDoc = (currentDoc: ProfileBuilderDocument) => {
    const nameNode = currentDoc.nodes.find((n) => n.type === "name-text");
    const bioNode = currentDoc.nodes.find((n) => n.type === "description");
    const avatarNode = currentDoc.nodes.find((n) => n.type === "profile-image");
    const bannerNode = currentDoc.nodes.find((n) => n.type === "banner-image");

    const fields: Record<string, string> = {};
    if (nameNode?.config?.text !== undefined) fields.displayName = String(nameNode.config.text).slice(0, 64);
    if (bioNode?.config?.text !== undefined) fields.bio = String(bioNode.config.text).slice(0, 500);
    if (avatarNode?.config?.src !== undefined) fields.avatarUrl = String(avatarNode.config.src);
    if (bannerNode?.config?.src !== undefined) fields.bannerUrl = String(bannerNode.config.src);
    return fields;
  };

  // Real Save Draft & Auto-Publish-When-Published (local draft + remote /api/profile/me persistence)
  const performSaveDraft = useCallback(
    async (silent = false) => {
      const seq = ++saveSeqRef.current;
      setSaveStatus("saving");
      setErrorBanner(null);

      try {
        const storageKey = user?.id ? `${DRAFT_STORAGE_KEY}_${user.id}` : DRAFT_STORAGE_KEY;
        localStorage.setItem(storageKey, JSON.stringify(doc));
        localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(doc));
      } catch { }

      try {
        const currentlyPublished = Boolean(isPublishedRef.current || doc.metadata?.lastPublishedAt);
        const profileFields = extractProfileFieldsFromDoc(doc);
        const clientRequestId =
          !silent && typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
            ? crypto.randomUUID()
            : undefined;
        const res = await apiFetch("/api/profile/me", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...profileFields,
            saveMode: silent ? "autosave" : "manual_save_draft",
            ...(clientRequestId ? { clientRequestId } : {}),
            designConfig: buildDesignConfigPayload(doc, currentlyPublished),
            ...(knownProfileVersionRef.current !== undefined
              ? { expectedVersion: knownProfileVersionRef.current }
              : {}),
          }),
        });

        const payload = await res.json().catch(() => ({}));
        if (!res.ok) {
          if (res.status === 409 && typeof payload?.currentVersion === "number") {
            knownProfileVersionRef.current = payload.currentVersion;
          }
          throw new Error(payload?.error || `Save failed (${res.status})`);
        }

        if (typeof payload?.profileVersion === "number") {
          knownProfileVersionRef.current = payload.profileVersion;
        }

        // Do not overwrite newer unsaved edits if user kept typing while request was in flight
        if (seq !== saveSeqRef.current) {
          return;
        }

        const timeStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        setLastSavedTime(timeStr);
        setIsDirty(false);
        isDirtyRef.current = false;
        setSaveStatus("saved");
        if (!silent) {
          showToast(currentlyPublished ? "Saved & updated live public profile" : "Draft saved");
        }
        setTimeout(() => {
          setSaveStatus((s) => (s === "saved" ? "ready" : s));
        }, 2200);
      } catch (err: unknown) {
        if (seq !== saveSeqRef.current) return;
        const offline = typeof window !== "undefined" && !navigator.onLine;
        setSaveStatus(offline ? "offline" : "error");
        if (!silent) {
          setErrorBanner(
            offline
              ? "Offline: saved draft locally only."
              : err instanceof Error
                ? err.message
                : "Failed to save draft to server."
          );
        }
      }
    },
    [doc, showToast, user?.id]
  );

  // Debounced auto-save
  useEffect(() => {
    if (!doc.preferences.autoSaveEnabled || !isDirty) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      performSaveDraft(true);
    }, Math.max(1, doc.preferences.autoSaveDelaySec || 2) * 1000);
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, [doc, isDirty, performSaveDraft]);

  // Real Validated Publish workflow
  const handlePublish = async () => {
    const validation = validateProfileBuilderDocument(doc);
    if (!validation.valid) {
      setSaveStatus("error");
      setErrorBanner(`Publish blocked: ${validation.errors[0]}`);
      return;
    }

    const seq = ++saveSeqRef.current;
    setSaveStatus("publishing");
    setErrorBanner(null);

    try {
      const nowIso = new Date().toISOString();
      const publishedDoc: ProfileBuilderDocument = {
        ...doc,
        metadata: {
          ...doc.metadata,
          updatedAt: nowIso,
          lastPublishedAt: nowIso,
        },
      };
      const profileFields = extractProfileFieldsFromDoc(publishedDoc);
      const res = await apiFetch("/api/profile/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...profileFields,
          saveMode: "publish",
          designConfig: buildDesignConfigPayload(publishedDoc, true),
        }),
      });

      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload?.error || `Server rejected publish (${res.status}).`);
      }

      if (typeof payload?.profileVersion === "number") {
        knownProfileVersionRef.current = payload.profileVersion;
      }

      isPublishedRef.current = true;
      setIsPublishedState(true);
      setDoc(publishedDoc);
      try {
        const storageKey = user?.id ? `${DRAFT_STORAGE_KEY}_${user.id}` : DRAFT_STORAGE_KEY;
        localStorage.setItem(storageKey, JSON.stringify(publishedDoc));
        localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(publishedDoc));
      } catch { }

      if (seq === saveSeqRef.current) {
        setIsDirty(false);
        isDirtyRef.current = false;
        setSaveStatus("saved");
        setLastSavedTime(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
      }
      await refreshUser?.();
      posthog.capture("profile_published", {
        component_count: publishedDoc.nodes.length,
        is_premium: isPremium,
      });
      showToast("Published live to your public Pixel.gg profile!");
    } catch (err: unknown) {
      setSaveStatus("error");
      setErrorBanner(
        err instanceof Error ? err.message : "Publish failed. Your local changes are preserved."
      );
    }
  };

  const extractDocFromHistorySnapshot = useCallback(
    (snap: ProfileHistorySnapshotDetail): ProfileBuilderDocument => {
      const snapCfg = (snap.data?.designConfig || {}) as Record<string, unknown>;
      const rawCandidate =
        (snapCfg.draftProfileBuilder as ProfileBuilderDocument | undefined) ||
        (snapCfg.profileBuilder as ProfileBuilderDocument | undefined);
      const snapSeed = {
        displayName: snap.data?.displayName || identitySeed.displayName,
        username: identitySeed.username,
        bio: snap.data?.bio || identitySeed.bio,
        avatarUrl: snap.data?.avatarUrl || identitySeed.avatarUrl,
        bannerUrl: snap.data?.bannerUrl || identitySeed.bannerUrl,
      };
      const base = createDefaultReferenceDocument(snapSeed);
      if (rawCandidate && rawCandidate.version === "2.0" && Array.isArray(rawCandidate.nodes)) {
        return hydrateDocumentIdentity(
          {
            ...base,
            ...rawCandidate,
            canvas: { ...base.canvas, ...(rawCandidate.canvas || {}) },
            preferences: { ...base.preferences, ...(rawCandidate.preferences || {}) },
            metadata: { ...base.metadata, ...(rawCandidate.metadata || {}) },
          },
          snapSeed
        );
      }
      return base;
    },
    [identitySeed]
  );

  // Redirect directly to the live public profile page (or owner preview query when not yet published)
  const handleViewPublicProfile = () => {
    if (!user?.username) {
      setErrorBanner("Sign in to view your Pixel.gg public page.");
      return;
    }
    const published = Boolean(isPublishedRef.current || doc.metadata?.lastPublishedAt);
    const targetUrl = `/${encodeURIComponent(user.username)}${published ? "" : "?preview=1"}`;
    window.location.assign(targetUrl);
  };

  const handleConfirmResetToDefault = () => {
    const resetDoc = createDefaultReferenceDocument({
      displayName: user?.globalName || user?.username || identitySeed.displayName,
      username: user?.username || identitySeed.username,
      bio: null,
      avatarUrl: user?.avatar || identitySeed.avatarUrl,
      bannerUrl: user?.banner || identitySeed.bannerUrl,
    });
    // Preserve lastPublishedAt marker if the profile was previously published
    if (doc.metadata?.lastPublishedAt) {
      resetDoc.metadata.lastPublishedAt = doc.metadata.lastPublishedAt;
    }
    setDoc(resetDoc);
    setDockAddedIds([]);
    setSelectedId("embed-profile-root");
    setRpcHistoryMap(buildInitialRpcHistories(resetDoc.nodes));
    commitSnapshot(resetDoc.canvas, resetDoc.nodes, "embed-profile-root");
    setIsResetModalOpen(false);
    showToast("Reset design to default. Click Save Draft when ready to save.");
  };

  const handlePreviewHistorySnapshot = (snap: ProfileHistorySnapshotDetail) => {
    const snapshotDoc = extractDocFromHistorySnapshot(snap);
    setPreviewModalState({
      open: true,
      mode: "history",
      snapshotDoc,
      historyMeta: {
        id: snap.id,
        createdAt: snap.createdAt,
        profileVersion: snap.profileVersion,
      },
      historyDetail: snap,
    });
  };

  const handleRestoreHistorySnapshot = (snap: ProfileHistorySnapshotDetail) => {
    const restoredDoc = extractDocFromHistorySnapshot(snap);
    // Preserve publication timestamp marker so Save Draft keeps live status intact
    if (isPublishedRef.current && doc.metadata?.lastPublishedAt) {
      restoredDoc.metadata = {
        ...restoredDoc.metadata,
        lastPublishedAt: doc.metadata.lastPublishedAt,
      };
    }
    restoredDoc.metadata = {
      ...restoredDoc.metadata,
      updatedAt: new Date().toISOString(),
    };
    setDoc(restoredDoc);
    setSelectedId("embed-profile-root");
    commitSnapshot(restoredDoc.canvas, restoredDoc.nodes, "embed-profile-root");
    setPreviewModalState({ open: false, mode: "draft" });
    showToast(`Restored draft v${snap.profileVersion} into editor. Click Save Draft to persist.`);
  };

  const handleExport = async (kind: "png" | "design-json" | "template-json") => {
    const validation = validateProfileBuilderDocument(doc);
    if (!validation.valid) {
      setErrorBanner(`Export blocked: ${validation.errors[0]}`);
      return;
    }
    try {
      if (kind === "png") {
        await exportProfileBuilderPng(doc, 1);
        posthog.capture("profile_exported", { export_format: "png" });
        showToast("Exported profile image (PNG)");
      } else if (kind === "design-json") {
        exportProfileBuilderJson(doc, "design");
        posthog.capture("profile_exported", { export_format: "design_json" });
        showToast("Exported profile design (JSON)");
      } else {
        exportProfileBuilderJson(doc, "template");
        posthog.capture("profile_exported", { export_format: "template_json" });
        showToast("Exported reusable profile template");
      }
    } catch {
      setErrorBanner("Export failed. Cross-origin assets may block raster PNG export.");
    }
  };

  const handleSelectNode = useCallback(
    (id: string | null) => {
      setSelectedId(id);
      setActiveGradientLayerId(null);
      const nextNode = id ? doc.nodes.find((n) => n.id === id) : null;
      if (
        nextNode &&
        (nextNode.type === "name-text" ||
          nextNode.type === "subtitle" ||
          nextNode.type === "description" ||
          nextNode.type === "rpc-title" ||
          nextNode.type === "rpc-details" ||
          nextNode.type === "rpc-state" ||
          nextNode.type === "rpc-status" ||
          nextNode.type === "rpc-timestamp")
      ) {
        setActiveGradientTarget("text");
      } else if (
        nextNode &&
        (nextNode.type === "image" ||
          nextNode.type === "profile-image" ||
          nextNode.type === "banner-image" ||
          (nextNode.type === "rpc-icon" && nextNode.config?.imageOverlayEnabled))
      ) {
        setActiveGradientTarget("image-overlay");
      } else {
        setActiveGradientTarget("background");
      }
    },
    [doc.nodes]
  );

  const selectedNode = doc.nodes.find((n) => n.id === selectedId) || null;
  const activeEmbedNode =
    (selectedNode?.type === "embed" ? selectedNode : doc.nodes.find((n) => n.type === "embed")) ||
    null;

  // Protected StudioFloatingDock callback bridge
  const handleDockToggleTool = useCallback((tool: string) => {
    setDockActiveTool((prev) => (prev === tool ? null : tool));
  }, []);

  const handleDockCloseTool = useCallback(() => {
    setDockActiveTool(null);
  }, []);

  const renderDockToolPanel = useCallback(
    (activeTool: string | null) => (
      <DockBridgePanel
        activeTool={activeTool}
        canvas={doc.canvas}
        nodes={doc.nodes}
        dockAddedIds={dockAddedIds}
        selectedId={selectedId}
        onSelect={setSelectedId}
        onAddComponentFromDock={(type, extra) => {
          const newId = insertComponent(type, undefined, undefined, undefined, extra);
          if (newId) setDockAddedIds((prev) => [...prev, newId]);
        }}
        onApplyPresetTemplate={() => {
          const resetDoc = createDefaultReferenceDocument({
            displayName: liveData.displayName,
            username: liveData.username,
            bio: liveData.bio,
            avatarUrl: liveData.avatarUrl,
            bannerUrl: liveData.bannerUrl,
          });
          setDoc(resetDoc);
          setDockAddedIds([]);
          setSelectedId("embed-profile-root");
          commitSnapshot(resetDoc.canvas, resetDoc.nodes, "embed-profile-root");
        }}
        onUpdateCanvas={handleUpdateCanvas}
        onUpdateNode={(id, updates) => handleUpdateNode(id, updates)}
        onToggleVisibility={handleToggleVisibility}
        onToggleLock={handleToggleLock}
        onReorderNode={(id, dir) => handleReorderNode(id, dir)}
        onDeleteNode={handleDeleteNode}
      />
    ),
    [
      commitSnapshot,
      doc.canvas,
      doc.nodes,
      dockAddedIds,
      handleDeleteNode,
      handleReorderNode,
      handleToggleLock,
      handleToggleVisibility,
      handleUpdateCanvas,
      handleUpdateNode,
      insertComponent,
      liveData,
      selectedId,
    ]
  );

  return (
    <div
      className="flex-1 flex flex-col w-full h-full overflow-hidden bg-[#050507] text-[#ededed] font-mono"
      data-testid="profile-builder-studio"
    >
      {/* Top Toolbar */}
      <TopToolbar
        title={doc.title}
        onUpdateTitle={(title) => setDoc((p) => ({ ...p, title }))}
        saveStatus={saveStatus}
        lastSavedTime={lastSavedTime}
        errorMessage={errorBanner}
        canUndo={historyIdx > 0}
        canRedo={historyIdx < history.length - 1}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onResetToDefault={() => setIsResetModalOpen(true)}
        deviceMode={deviceMode}
        onDeviceModeChange={setDeviceMode}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onExport={handleExport}
        onViewPublicProfile={handleViewPublicProfile}
        onSaveDraft={() => performSaveDraft(false)}
        onPublish={handlePublish}
        canvas={doc.canvas}
        selectedNode={selectedNode}
        activeEmbedNode={activeEmbedNode}
        onSelectCanvas={() => setSelectedId(null)}
        onAlignNode={handleAlignNode}
        onReorderNode={handleReorderNode}
        onToggleLockNode={handleToggleLock}
        onDuplicateNode={handleDuplicateNode}
        onDeleteNode={handleDeleteNode}
      />

      {/* Actionable Validation / Save Error Banner */}
      {errorBanner && (
        <div
          className="px-4 py-2 bg-red-950/70 border-b border-red-800/70 text-red-200 text-[11px] flex items-center justify-between gap-2 shrink-0"
          data-testid="builder-error-banner"
        >
          <span className="flex items-center gap-2">
            <AlertCircle size={13} className="text-red-400 shrink-0" />
            <span>{errorBanner}</span>
          </span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="text-red-300 hover:text-white cursor-pointer"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Main 3-Column Studio Body */}
      <div ref={studioBodyRef} className="flex-1 flex min-h-0 overflow-hidden relative">
        {/* Main Dock State 3: Full Elements Panel (Mutually exclusive with Main Component Dock) */}
        <AnimatePresence mode="wait" initial={false}>
          {dockNavState === "elements-panel" && (
            <AddElementPanel
              key="builder-elements-panel"
              onAddComponent={(type) => insertComponent(type)}
              onClose={() => setDockNavState("expanded-dock")}
              isPremiumOrAdmin={isPremium}
              heartCount={countHeartNodes(doc.nodes)}
              onLockedFeature={(reason) => {
                setErrorBanner(reason);
                showToast(reason);
                setTimeout(() => setErrorBanner(null), 4500);
              }}
            />
          )}
        </AnimatePresence>

        {/* Center: Main Canvas Workspace */}
        <div className="flex-1 relative flex flex-col min-w-0 h-full overflow-hidden">
          <ProfileCanvasWorkspace
            document={doc}
            deviceMode={deviceMode}
            selectedId={selectedId}
            isPremiumOrAdmin={isPremium}
            isAdmin={isAdmin}
            liveData={liveData}
            zoom={zoom}
            onZoomChange={setZoom}
            onSelect={handleSelectNode}
            onUpdateCanvas={handleUpdateCanvas}
            activeGradientLayerId={activeGradientLayerId}
            onSelectGradientLayer={setActiveGradientLayerId}
            activeGradientTarget={activeGradientTarget}
            onUpdateNode={handleUpdateNode}
            onReplaceNodes={handleReplaceNodes}
            onCommitHistory={handleCommitHistory}
            onDuplicateNode={handleDuplicateNode}
            onDeleteNode={handleDeleteNode}
            onInsertChild={(parentId, type, extra) => {
              insertComponent(type, parentId, undefined, undefined, extra);
            }}
            onDropComponent={(type, targetParentId, x, y) =>
              insertComponent(type, targetParentId, x, y)
            }
            onQuickAddGalleryImage={(galleryId) => {
              setMediaModalState({
                open: true,
                title: "Add Image to Gallery",
                initialUrl: "",
                targetSlot: "gallery",
                onApply: (url) =>
                  insertComponent("image", galleryId, undefined, undefined, {
                    config: { src: url, fit: "cover" },
                  }),
              });
            }}
            onEditBanner={(bannerNode) => {
              if (!bannerNode.config?.src) return;
              setMediaModalState({
                open: true,
                title: `Edit ${bannerNode.name}`,
                initialUrl: bannerNode.config.src,
                targetSlot: "banner",
                bannerAspectRatio:
                  bannerNode.height > 0 ? bannerNode.width / bannerNode.height : 600 / 180,
                bannerTargetWidth: bannerNode.width,
                bannerTargetHeight: bannerNode.height,
                editBannerConfig: {
                  src: bannerNode.config.src,
                  imageCrop: bannerNode.config.imageCrop,
                },
                onApply: (url, meta) =>
                  handleUpdateNode(bannerNode.id, {
                    config: {
                      ...bannerNode.config,
                      src: url,
                      imageCrop: meta?.imageCrop,
                    },
                  }),
              });
            }}
            onOpenLivePreview={() => setPreviewModalState({ open: true, mode: "draft" })}
          />
        </div>

        {/* Secondary Dock & Unified Editor Panel (Properties, Layers, Add Elements) */}
        <SecondaryDockPanelSystem
          hostRef={studioBodyRef}
          canvas={doc.canvas}
          nodes={doc.nodes}
          selectedNode={selectedNode}
          selectedId={selectedId}
          deviceMode={deviceMode}
          isFounder={user?.id === "cmw4fbemh0000a1sa2h3h5zzk"}
          isPremiumOrAdmin={isPremium}
          isAdmin={isAdmin}
          rpcTemplates={rpcTemplates}
          onApplyRpcTemplate={handleApplyRpcTemplate}
          onSaveRpcTemplate={handleSaveRpcTemplate}
          onDeleteRpcTemplate={handleDeleteRpcTemplate}
          rpcHistoryMap={rpcHistoryMap}
          onUndoCustomRpc={handleUndoCustomRpc}
          onRedoCustomRpc={handleRedoCustomRpc}
          onResetCustomRpc={handleResetCustomRpc}
          activeGradientLayerId={activeGradientLayerId}
          onSelectGradientLayer={setActiveGradientLayerId}
          activeGradientTarget={activeGradientTarget}
          onSelectGradientTarget={setActiveGradientTarget}
          onInsertChild={(parentId, type, extra) => {
            insertComponent(type, parentId, undefined, undefined, extra);
          }}
          onRestrictedFeature={reportRestrictedFeature}
          onSelect={handleSelectNode}
          onUpdateCanvas={handleUpdateCanvas}
          onUpdateNode={handleUpdateNode}
          onOpenMediaPicker={(cb, title, init, targetSlot, options) =>
            setMediaModalState({
              open: true,
              title,
              initialUrl: init || "",
              targetSlot,
              bannerAspectRatio: options?.bannerAspectRatio,
              bannerTargetWidth: options?.bannerTargetWidth,
              bannerTargetHeight: options?.bannerTargetHeight,
              editBannerConfig: options?.editBannerConfig ?? null,
              onApply: cb,
            })
          }
          badgeInventory={badgeInventory}
          onOpenBadgePicker={(opts) => setBadgeModalState({ open: true, ...opts })}
          onAddDecorationBadge={(badge, anchorNode) => {
            const latestDoc = docRef.current || doc;
            const existingBadgeNodes = latestDoc.nodes.filter((n) => n.type === "profile-badge");
            const offsetIdx = existingBadgeNodes.length;
            const baseX = anchorNode ? anchorNode.x + (offsetIdx % 4) * 52 : 36 + (offsetIdx % 4) * 52;
            const baseY = anchorNode ? anchorNode.y + Math.floor(offsetIdx / 4) * 52 : 240 + Math.floor(offsetIdx / 4) * 52;
            insertComponentRef.current("profile-badge", null, baseX, baseY, {
              name: badge.name,
              config: {
                badgeId: badge.id,
                badgeSource: badge.source || "official",
                badgeCustomImageUrl: badge.imageUrl,
                badgeCustomAssetId: badge.assetId,
                badgeCustomName: badge.name,
                badgeIsAnimated: badge.isAnimated,
                badgeDisplayMode: "icon-only",
                badgeColorMode: "original",
                badgeColor: badge.defaultColor || "#ffffff",
                unifiedBadge: {
                  id: badge.id,
                  name: badge.name,
                  iconUrl: badge.imageUrl,
                  assetId: badge.assetId,
                  source: badge.source || "official",
                  isAnimated: badge.isAnimated,
                  glyphIcon: badge.icon,
                  defaultColor: badge.defaultColor || "#ffffff",
                  displayStyle: "icon-only",
                  icon: {
                    enabled: true,
                    size: 24,
                    opacity: 1,
                    horizontalPosition: 0,
                    verticalPosition: 0,
                    alignment: "center",
                    spacing: 0,
                    colorMode: "original",
                    color: badge.defaultColor || "#ffffff",
                  },
                  background: {
                    enabled: true,
                    type: "solid",
                    color: "#111116",
                    gradientTo: "#262634",
                    gradientAngle: 135,
                    opacity: 0.85,
                    horizontalPosition: 0,
                    verticalPosition: 0,
                  },
                  border: {
                    enabled: true,
                    color: "#2a2a34",
                    width: 1,
                    radius: 10,
                    opacity: 1,
                  },
                  text: {
                    enabled: true,
                    color: badge.defaultColor || "#ffffff",
                    fontSize: 12,
                    fontWeight: 600,
                    fontFamily: "JetBrains Mono, monospace",
                    align: "left",
                    letterSpacing: 0,
                    horizontalPosition: 0,
                    verticalPosition: 0,
                  },
                  layout: {
                    padding: 6,
                    margin: 0,
                    gap: 6,
                    horizontalAlign: "center",
                    verticalAlign: "center",
                  },
                  effects: {
                    shadow: false,
                    shadowBlur: 12,
                    shadowColor: "#000000",
                    glow: false,
                    glowIntensity: 12,
                    glowColor: badge.defaultColor || "#ffffff",
                    hoverEffect: "none",
                    animation: "none",
                    opacity: 1,
                  },
                },
              },
            });
          }}
          onAddGalleryImage={(galleryId, url) =>
            insertComponent("image", galleryId, undefined, undefined, {
              config: { src: url || "", fit: "cover" },
            })
          }
          onRenameNode={(id, name) => handleUpdateNode(id, { name })}
          onToggleVisibility={handleToggleVisibility}
          onToggleLock={handleToggleLock}
          onDuplicateNode={handleDuplicateNode}
          onDeleteNode={handleDeleteNode}
          onReorderNode={(id, dir) => handleReorderNode(id, dir)}
          onReparentNode={handleReparentNode}
          onMoveLayerRelative={handleMoveLayerRelative}
          onInvalidDrop={(reason) => {
            setErrorBanner(reason);
            setTimeout(() => setErrorBanner(null), 3500);
          }}
          onAddIndependentElement={handleAddIndependentElement}
          dockState={secondaryDockState}
          onDockStateChange={setSecondaryDockState}
          onOpenAddElementsModal={() => setIsAddElementsModalOpen(true)}
        />

        {/* Central Component-Selection Window for Independent Top-Level Canvas Elements */}
        <AddElementsModal
          isOpen={isAddElementsModalOpen}
          onClose={() => setIsAddElementsModalOpen(false)}
          onAddIndependentElement={handleAddIndependentElement}
        />
      </div>

      {/* Settings, Reset, Live Preview & Media Upload Modals */}
      <BuilderSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        preferences={doc.preferences}
        canvas={doc.canvas}
        onUpdatePreferences={handleUpdatePreferences}
        onUpdateCanvas={handleUpdateCanvas}
        onPreviewHistorySnapshot={handlePreviewHistorySnapshot}
        onRestoreHistorySnapshot={handleRestoreHistorySnapshot}
      />

      <ResetConfirmModal
        isOpen={isResetModalOpen}
        onCancel={() => setIsResetModalOpen(false)}
        onConfirm={handleConfirmResetToDefault}
      />

      <ProfilePreviewModal
        isOpen={previewModalState.open}
        onClose={() => setPreviewModalState((p) => ({ ...p, open: false }))}
        document={
          previewModalState.mode === "history" && previewModalState.snapshotDoc
            ? previewModalState.snapshotDoc
            : doc
        }
        deviceMode={deviceMode}
        onDeviceModeChange={setDeviceMode}
        liveData={liveData}
        mode={previewModalState.mode}
        historyMeta={previewModalState.historyMeta}
        onRestoreHistory={
          previewModalState.historyDetail
            ? () => handleRestoreHistorySnapshot(previewModalState.historyDetail!)
            : undefined
        }
        publicUrl={
          user?.username
            ? `/${encodeURIComponent(user.username)}${isPublishedState || doc.metadata?.lastPublishedAt ? "" : "?preview=1"
            }`
            : null
        }
        isPublished={Boolean(isPublishedState || doc.metadata?.lastPublishedAt)}
      />

      {authStatus === "INITIALIZING" && !hasHydrated && (
        <div
          className="fixed inset-0 z-40 bg-[#050507]/85 backdrop-blur-sm flex flex-col items-center justify-center gap-2 text-xs text-neutral-300"
          data-testid="studio-auth-loading"
        >
          <span className="w-2.5 h-2.5 rounded-full bg-white animate-pulse" />
          <span>Loading your Pixel.gg Studio profile...</span>
        </div>
      )}

      {mediaModalState && (
        <MediaUploadModal
          isOpen={mediaModalState.open}
          onClose={() => setMediaModalState(null)}
          title={mediaModalState.title}
          initialUrl={mediaModalState.initialUrl}
          targetSlot={mediaModalState.targetSlot}
          bannerAspectRatio={mediaModalState.bannerAspectRatio}
          bannerTargetWidth={mediaModalState.bannerTargetWidth}
          bannerTargetHeight={mediaModalState.bannerTargetHeight}
          editBannerConfig={mediaModalState.editBannerConfig}
          onSelectMedia={mediaModalState.onApply}
        />
      )}

      {badgeModalState && (
        <BadgePickerModal
          isOpen={badgeModalState.open}
          title={badgeModalState.title}
          mode={badgeModalState.mode || "name-badge"}
          badges={badgeInventory}
          storeBadges={storeBadgeInventory}
          customBadges={customBadgeInventory}
          canUploadCustomBadges={canUploadCustomBadges}
          placedBadgeIds={doc.nodes
            .filter((n) => n.type === "profile-badge" && typeof n.config?.badgeId === "string")
            .map((n) => String(n.config.badgeId))}
          loading={badgeInventoryLoading}
          selectedBadgeId={badgeModalState.selectedBadgeId}
          onSelectBadge={badgeModalState.onSelect}
          onCustomBadgeUploaded={(newBadge) => {
            setCustomBadgeInventory((prev) => [newBadge, ...prev.filter((b) => b.id !== newBadge.id)]);
          }}
          onClose={() => setBadgeModalState(null)}
        />
      )}

      <SocialMediaWorkflowModal
        isOpen={isSocialWorkflowOpen}
        onClose={() => setIsSocialWorkflowOpen(false)}
        connectedOptions={connectedSocialOptions}
        onSaveManualLink={async (payload) => {
          if (authStatus !== "AUTHENTICATED") return;
          const res = await apiFetch("/api/profile/me/links", {
            method: "POST",
            body: JSON.stringify({
              url: payload.url,
              label: payload.label,
              icon: payload.platform,
              color: payload.color,
              visibility: true,
            }),
          });
          if (res.ok) {
            const created = await res.json();
            if (created && created.id) {
              setSavedProfileLinks((prev) => [...prev, created]);
            }
          }
        }}
        onConfirmAdd={(payload: SocialWorkflowConfirmPayload) => {
          const newId = insertComponent("social-group", null, undefined, undefined, {
            name: payload.label,
            width: 148,
            height: 40,
            config: {
              socialItems: [
                {
                  id: createBuilderId("soc"),
                  platform: payload.platform,
                  url: payload.url,
                  label: payload.label,
                  tooltip: payload.label,
                  visible: true,
                  style: "pill",
                  iconColor: payload.iconColor,
                },
              ],
              socialBadgeConfig: createDefaultSocialBadgeConfig(),
            },
          });
          if (newId) {
            setSecondaryDockState((prev) => ({
              ...prev,
              isPanelOpen: true,
              activeSection: "properties",
            }));
          }
        }}
      />

      {/* Non-intrusive Toast Notification */}
      {toastMsg && (
        <div className="fixed bottom-12 right-6 z-50 px-3.5 py-2 rounded-xl bg-[#111116] border border-[#2d2d37] text-white text-[11px] shadow-2xl flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-emerald-400" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* 3-State Component Dock (State 1: Normal | State 2: Expanded Dock; hidden in State 3) */}
      <AnimatePresence mode="wait" initial={false}>
        {dockNavState !== "elements-panel" &&
          React.Children.map(children, (child) => {
            if (React.isValidElement(child)) {
              return React.cloneElement(
                child as React.ReactElement<Record<string, unknown>>,
                {
                  componentDockMode: true,
                  dockViewState: dockNavState,
                  onDockViewStateChange: setDockNavState,
                  onAddComponent: (type: BuilderComponentType) => insertComponent(type),
                  selectedComponentType: selectedNode?.type ?? null,
                  savedRatio: preservedDockRatio,
                  onRatioChange: setPreservedDockRatio,
                  activeTool: dockActiveTool,
                  onToggleTool: handleDockToggleTool,
                  onCloseToolPanel: handleDockCloseTool,
                  renderToolPanel: renderDockToolPanel,
                }
              );
            }
            return child;
          })}
      </AnimatePresence>
    </div>
  );
};
