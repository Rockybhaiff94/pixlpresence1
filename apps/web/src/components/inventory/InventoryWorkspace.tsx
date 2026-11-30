"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Bookmark,
  Check,
  Clock,
  Copy,
  CopyPlus,
  ExternalLink,
  History,
  Image as ImageIcon,
  Layers,
  Loader2,
  Package,
  Play,
  RefreshCw,
  RotateCcw,
  Save,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { AccountLayout } from "@/components/account/AccountLayout";
import { apiFetch } from "@/lib/api";
import { uploadMediaAsset } from "@/lib/uploadAsset";

export type InventoryTab = "inventory" | "uploads" | "presets" | "history";

interface InventoryItemRecord {
  id: string;
  sourceKey: string;
  name: string;
  assetType: string;
  previewUrl?: string | null;
  assetUrl?: string | null;
  creatorName?: string | null;
  acquisitionType: "PURCHASED" | "FREE";
  acquiredAt: string;
}

interface UploadAssetRecord {
  id: string;
  name: string;
  url: string;
  size: string;
  rawSize: number;
  date: string;
  targetSlot?: string | null;
  broken?: boolean;
}

interface PresetRecord {
  id: string;
  name: string;
  description?: string | null;
  theme?: string | null;
  updatedAt: string;
}

interface HistoryRecord {
  id: string;
  source: "event" | "snapshot";
  actionType: string;
  presetName?: string | null;
  summary: string;
  canRestore: boolean;
  createdAt: string;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "External";
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatDateTime(raw?: string): string {
  if (!raw) return "Recently";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return "Recently";
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export const InventoryWorkspace: React.FC<{ initialTab?: InventoryTab }> = ({
  initialTab = "inventory",
}) => {
  const [activeTab, setActiveTab] = useState<InventoryTab>(initialTab);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState<string | null>(null);

  // Tab 1: My Inventory
  const [invItems, setInvItems] = useState<InventoryItemRecord[]>([]);
  const [invLoading, setInvLoading] = useState(false);
  const [invFilter, setInvFilter] = useState<"ALL" | "PURCHASED" | "FREE">("ALL");
  const [invTypeFilter, setInvTypeFilter] = useState<string>("ALL");
  const [invPage, setInvPage] = useState(1);
  const [invTotalPages, setInvTotalPages] = useState(1);

  // Tab 2: My Uploads (Image Host)
  const [uploads, setUploads] = useState<UploadAssetRecord[]>([]);
  const [uploadsLoading, setUploadsLoading] = useState(false);
  const [uploadsTotalCount, setUploadsTotalCount] = useState(0);
  const [uploadsTotalBytes, setUploadsTotalBytes] = useState(0);
  const [uploadsQuotaLimit, setUploadsQuotaLimit] = useState(50);
  const [uploadsPage, setUploadsPage] = useState(1);
  const [uploadsTotalPages, setUploadsTotalPages] = useState(1);
  const [directUrl, setDirectUrl] = useState("");
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Tab 3: Saved Presets
  const [presets, setPresets] = useState<PresetRecord[]>([]);
  const [presetsLoading, setPresetsLoading] = useState(false);
  const [newPresetName, setNewPresetName] = useState("");
  const [newPresetDesc, setNewPresetDesc] = useState("");
  const [savingPreset, setSavingPreset] = useState(false);
  const [busyPresetId, setBusyPresetId] = useState<string | null>(null);

  // Tab 4: History
  const [historyItems, setHistoryItems] = useState<HistoryRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyTotalPages, setHistoryTotalPages] = useState(1);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const notifyStatus = (msg: string) => {
    setErrorMsg(null);
    setStatusMsg(msg);
    setTimeout(() => setStatusMsg(null), 3500);
  };

  const loadInventory = useCallback(async () => {
    setInvLoading(true);
    try {
      const params = new URLSearchParams({
        page: String(invPage),
        limit: "24",
      });
      if (invFilter !== "ALL") params.set("acquisitionType", invFilter);
      if (invTypeFilter !== "ALL") params.set("assetType", invTypeFilter);
      const res = await apiFetch(`/api/inventory/items?${params.toString()}`, {
        cache: "no-store",
      });
      if (res.status === 401) {
        setErrorMsg("Sign in to view your Inventory.");
        return;
      }
      if (!res.ok) throw new Error("Failed to load inventory.");
      const data = await res.json();
      setInvItems(Array.isArray(data.items) ? data.items : []);
      setInvTotalPages(data.totalPages || 1);
    } catch (err: any) {
      setErrorMsg(err?.message || "Unable to load inventory.");
    } finally {
      setInvLoading(false);
    }
  }, [invPage, invFilter, invTypeFilter]);

  const loadUploads = useCallback(async () => {
    setUploadsLoading(true);
    try {
      const res = await apiFetch(
        `/api/rpc/assets?paginated=1&page=${uploadsPage}&limit=24`,
        { cache: "no-store" }
      );
      if (res.status === 401) {
        setErrorMsg("Sign in to view and upload hosted assets.");
        return;
      }
      if (!res.ok) throw new Error("Asset library is temporarily unavailable.");
      const data = await res.json();
      const rawItems: Array<Record<string, unknown>> = Array.isArray(data)
        ? data
        : Array.isArray(data?.items)
          ? data.items
          : [];
      setUploads(
        rawItems
          .map((a) => ({
            id: String(a.id || ""),
            name: String(a.fileName || "Uploaded asset"),
            url: String(a.url || a.processedUrl || a.originalUrl || ""),
            rawSize: Number(a.fileSize || 0),
            size: formatBytes(Number(a.fileSize || 0)),
            date: formatDateTime(typeof a.createdAt === "string" ? a.createdAt : undefined),
            targetSlot: typeof a.targetSlot === "string" ? a.targetSlot : null,
          }))
          .filter((item) => Boolean(item.id && item.url))
      );
      setUploadsTotalCount(typeof data?.totalCount === "number" ? data.totalCount : rawItems.length);
      setUploadsTotalBytes(typeof data?.totalBytes === "number" ? data.totalBytes : 0);
      setUploadsQuotaLimit(typeof data?.quotaLimit === "number" ? data.quotaLimit : 50);
      setUploadsTotalPages(typeof data?.totalPages === "number" ? data.totalPages : 1);
    } catch (err: any) {
      setErrorMsg(err?.message || "Unable to load your uploaded assets.");
    } finally {
      setUploadsLoading(false);
    }
  }, [uploadsPage]);

  const loadPresets = useCallback(async () => {
    setPresetsLoading(true);
    try {
      const res = await apiFetch("/api/inventory/presets?page=1&limit=50", {
        cache: "no-store",
      });
      if (res.status === 401) {
        setErrorMsg("Sign in to manage Saved Presets.");
        return;
      }
      if (!res.ok) throw new Error("Failed to load saved presets.");
      const data = await res.json();
      setPresets(Array.isArray(data.presets) ? data.presets : []);
    } catch (err: any) {
      setErrorMsg(err?.message || "Unable to load saved presets.");
    } finally {
      setPresetsLoading(false);
    }
  }, []);

  const loadHistory = useCallback(async () => {
    setHistoryLoading(true);
    try {
      const res = await apiFetch(
        `/api/inventory/history?page=${historyPage}&limit=20`,
        { cache: "no-store" }
      );
      if (res.status === 401) {
        setErrorMsg("Sign in to view configuration history.");
        return;
      }
      if (!res.ok) throw new Error("Failed to load history.");
      const data = await res.json();
      setHistoryItems(Array.isArray(data.history) ? data.history : []);
      setHistoryTotalPages(data.totalPages || 1);
    } catch (err: any) {
      setErrorMsg(err?.message || "Unable to load history.");
    } finally {
      setHistoryLoading(false);
    }
  }, [historyPage]);

  useEffect(() => {
    setErrorMsg(null);
    if (activeTab === "inventory") void loadInventory();
    else if (activeTab === "uploads") void loadUploads();
    else if (activeTab === "presets") void loadPresets();
    else if (activeTab === "history") void loadHistory();
  }, [activeTab, loadInventory, loadUploads, loadPresets, loadHistory]);

  const handleCopy = (url: string) => {
    if (typeof window !== "undefined") {
      navigator.clipboard.writeText(url);
      setCopiedUrl(url);
      setTimeout(() => setCopiedUrl(null), 2000);
    }
  };

  const handleUploadFile = async (file: File) => {
    if (uploading) return;
    setErrorMsg(null);
    setUploading(true);
    try {
      await uploadMediaAsset({
        file,
        kind: "image",
        targetSlot: "image_host",
      });
      notifyStatus(`Uploaded "${file.name}" successfully.`);
      await loadUploads();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to upload image.");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleAddExternal = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = directUrl.trim();
    if (!clean) return;
    setErrorMsg(null);
    try {
      const res = await apiFetch("/api/rpc/assets/external", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: clean }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data?.error || "Failed to register external URL.");
        return;
      }
      setDirectUrl("");
      notifyStatus("External image URL registered.");
      await loadUploads();
    } catch {
      setErrorMsg("Network error while registering external URL.");
    }
  };

  const handleDeleteUpload = async (item: UploadAssetRecord) => {
    if (deletingId) return;
    setErrorMsg(null);
    setDeletingId(item.id);
    try {
      const res = await apiFetch(`/api/rpc/assets/${encodeURIComponent(item.id)}`, {
        method: "DELETE",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data?.error || "Failed to delete asset from storage.");
        return;
      }
      setUploads((prev) => prev.filter((u) => u.id !== item.id));
      setUploadsTotalCount((c) => Math.max(0, c - 1));
      setUploadsTotalBytes((b) => Math.max(0, b - (item.rawSize || 0)));
      notifyStatus(`Deleted "${item.name}".`);
    } catch {
      setErrorMsg("Network error while deleting asset.");
    } finally {
      setDeletingId(null);
    }
  };

  const handleSavePreset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newPresetName.trim() || savingPreset) return;
    setSavingPreset(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch("/api/inventory/presets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: newPresetName.trim(),
          description: newPresetDesc.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data?.error || "Failed to save preset.");
        return;
      }
      setNewPresetName("");
      setNewPresetDesc("");
      notifyStatus(`Saved preset "${data.preset?.name || "Preset"}".`);
      await loadPresets();
    } catch {
      setErrorMsg("Network error while saving preset.");
    } finally {
      setSavingPreset(false);
    }
  };

  const handlePresetAction = async (
    preset: PresetRecord,
    action: "apply" | "update" | "duplicate" | "delete"
  ) => {
    if (busyPresetId) return;
    setBusyPresetId(preset.id);
    setErrorMsg(null);
    try {
      let res: Response;
      if (action === "apply") {
        res = await apiFetch(`/api/inventory/presets/${preset.id}/apply`, { method: "POST" });
      } else if (action === "update") {
        res = await apiFetch(`/api/inventory/presets/${preset.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refreshFromCurrentProfile: true }),
        });
      } else if (action === "duplicate") {
        res = await apiFetch(`/api/inventory/presets/${preset.id}/duplicate`, { method: "POST" });
      } else {
        res = await apiFetch(`/api/inventory/presets/${preset.id}`, { method: "DELETE" });
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data?.error || `Failed to ${action} preset.`);
        return;
      }
      notifyStatus(
        action === "apply"
          ? `Applied preset "${preset.name}" to your profile.`
          : action === "update"
            ? `Updated "${preset.name}" with current profile.`
            : action === "duplicate"
              ? `Duplicated "${preset.name}".`
              : `Deleted preset "${preset.name}".`
      );
      await loadPresets();
    } catch {
      setErrorMsg("Network error while updating preset.");
    } finally {
      setBusyPresetId(null);
    }
  };

  const handleRestoreHistory = async (entry: HistoryRecord) => {
    if (!entry.canRestore || restoringId) return;
    setRestoringId(entry.id);
    setErrorMsg(null);
    try {
      const res = await apiFetch(`/api/inventory/history/${encodeURIComponent(entry.id)}/restore`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data?.error || "Failed to restore configuration.");
        return;
      }
      notifyStatus("Restored historical profile configuration.");
      await loadHistory();
    } catch {
      setErrorMsg("Network error while restoring configuration.");
    } finally {
      setRestoringId(null);
    }
  };

  const tabs: Array<{ id: InventoryTab; label: string; icon: React.ReactNode }> = [
    { id: "inventory", label: "My Inventory", icon: <Package size={14} /> },
    { id: "uploads", label: "My Uploads", icon: <ImageIcon size={14} /> },
    { id: "presets", label: "Saved Presets", icon: <Bookmark size={14} /> },
    { id: "history", label: "History", icon: <History size={14} /> },
  ];

  return (
    <AccountLayout>
      <div className="space-y-6 font-mono text-[#ededed]">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-6 border-b border-[#202020]">
          <div>
            <div className="flex items-center gap-2 text-[10px] text-neutral-500 uppercase tracking-widest">
              <span>ASSETS & CONFIGURATIONS</span>
              <span>/</span>
              <span className="text-white">INVENTORY</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white mt-1">
              INVENTORY.
            </h1>
            <p className="text-xs text-neutral-400 mt-1">
              Manage owned store assets, uploaded media files, saved profile presets, and configuration history.
            </p>
          </div>

          {activeTab === "uploads" && (
            <div className="px-3.5 py-1.5 rounded-lg bg-[#111111] border border-[#242424] text-xs shrink-0">
              <span className="text-neutral-500">QUOTA: </span>
              <span className="text-white font-bold">
                {uploadsTotalCount} / {uploadsQuotaLimit} ASSETS
              </span>
              {uploadsTotalBytes > 0 && (
                <span className="text-neutral-500 ml-2">({formatBytes(uploadsTotalBytes)})</span>
              )}
            </div>
          )}
        </div>

        {/* Category Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-[#202020] pb-3">
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                data-testid={`inventory-tab-${tab.id}`}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? "bg-white text-black"
                    : "bg-[#111111] text-neutral-400 border border-[#242424] hover:text-white"
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {errorMsg && (
          <div
            className="p-3 rounded-xl bg-red-950/50 border border-red-800/60 text-red-200 text-xs flex items-center gap-2"
            data-testid="inventory-error"
          >
            <AlertCircle size={14} className="shrink-0 text-red-400" />
            <span>{errorMsg}</span>
          </div>
        )}

        {statusMsg && (
          <div
            className="p-3 rounded-xl bg-emerald-950/50 border border-emerald-800/60 text-emerald-200 text-xs flex items-center gap-2"
            data-testid="inventory-status"
          >
            <Check size={14} className="shrink-0 text-emerald-400" />
            <span>{statusMsg}</span>
          </div>
        )}

        {/* 1. MY INVENTORY */}
        {activeTab === "inventory" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                {(["ALL", "PURCHASED", "FREE"] as const).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => {
                      setInvPage(1);
                      setInvFilter(f);
                    }}
                    className={`px-3 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                      invFilter === f
                        ? "bg-white text-black"
                        : "bg-[#111111] border border-[#242424] text-neutral-400 hover:text-white"
                    }`}
                  >
                    {f === "ALL" ? "All Owned" : f === "PURCHASED" ? "Purchased" : "Free"}
                  </button>
                ))}
              </div>
              <select
                value={invTypeFilter}
                onChange={(e) => {
                  setInvPage(1);
                  setInvTypeFilter(e.target.value);
                }}
                className="px-3 py-1.5 rounded-md bg-[#111111] border border-[#242424] text-xs text-white outline-none"
              >
                <option value="ALL">All Types</option>
                <option value="template">Templates</option>
                <option value="badge">Badges</option>
                <option value="icon">Icons</option>
                <option value="decoration">Decorations</option>
                <option value="gif">GIFs</option>
                <option value="asset">Other Assets</option>
              </select>
            </div>

            {invLoading ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-neutral-500">
                <Loader2 size={14} className="animate-spin" />
                <span>Loading owned inventory...</span>
              </div>
            ) : invItems.length === 0 ? (
              <div className="p-10 rounded-2xl bg-[#0a0a0a] border border-[#202020] text-center space-y-2">
                <Package size={24} className="mx-auto text-neutral-600" />
                <p className="text-sm font-semibold text-white">No owned items yet</p>
                <p className="text-xs text-neutral-500">
                  Purchased store assets, badges, and free templates you acquire will appear here automatically.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {invItems.map((item) => (
                  <div
                    key={item.id}
                    className="p-4 rounded-xl bg-[#0c0c0f] border border-[#222228] flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start gap-3">
                      <div className="w-12 h-12 rounded-lg bg-[#15151c] border border-[#262630] flex items-center justify-center overflow-hidden shrink-0">
                        {item.previewUrl || item.assetUrl ? (
                          <img
                            src={item.previewUrl || item.assetUrl || ""}
                            alt={item.name}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Layers size={18} className="text-neutral-500" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="text-xs font-bold text-white truncate">{item.name}</h3>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold shrink-0 ${
                              item.acquisitionType === "PURCHASED"
                                ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                                : "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                            }`}
                          >
                            {item.acquisitionType}
                          </span>
                        </div>
                        <p className="text-[10px] text-neutral-400 uppercase mt-0.5">
                          {item.assetType} &bull; {item.creatorName || "Pixel.gg"}
                        </p>
                        <p className="text-[10px] text-neutral-500 mt-1">
                          Acquired {formatDateTime(item.acquiredAt)}
                        </p>
                      </div>
                    </div>

                    {item.assetUrl && (
                      <div className="flex items-center gap-2 pt-2 border-t border-[#1b1b22]">
                        <button
                          type="button"
                          onClick={() => handleCopy(item.assetUrl!)}
                          className="flex-1 py-1.5 rounded bg-[#16161d] hover:bg-[#1e1e28] text-[10px] text-white flex items-center justify-center gap-1 cursor-pointer"
                        >
                          {copiedUrl === item.assetUrl ? <Check size={11} /> : <Copy size={11} />}
                          <span>{copiedUrl === item.assetUrl ? "Copied" : "Copy URL"}</span>
                        </button>
                        <a
                          href={item.assetUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1.5 rounded bg-[#16161d] hover:bg-[#1e1e28] text-[10px] text-neutral-300 hover:text-white"
                          title="Open asset"
                        >
                          <ExternalLink size={11} />
                        </a>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {invTotalPages > 1 && (
              <div className="flex items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  disabled={invPage <= 1}
                  onClick={() => setInvPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1 rounded bg-[#111111] border border-[#242424] text-xs disabled:opacity-40 cursor-pointer"
                >
                  Prev
                </button>
                <span className="text-xs text-neutral-400">
                  Page {invPage} of {invTotalPages}
                </span>
                <button
                  type="button"
                  disabled={invPage >= invTotalPages}
                  onClick={() => setInvPage((p) => p + 1)}
                  className="px-3 py-1 rounded bg-[#111111] border border-[#242424] text-xs disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        )}

        {/* 2. MY UPLOADS (Existing Image Host) */}
        {activeTab === "uploads" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <label
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const f = e.dataTransfer.files?.[0];
                  if (f) void handleUploadFile(f);
                }}
                className={`p-8 rounded-2xl bg-[#0a0a0a] border-2 border-dashed flex flex-col items-center justify-center text-center space-y-3 transition-colors nt-crosshair ${
                  uploading
                    ? "border-white/40 cursor-wait opacity-80"
                    : "border-[#242424] hover:border-neutral-500 cursor-pointer"
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  disabled={uploading}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadFile(f);
                  }}
                  className="hidden"
                  data-testid="image-host-file-input"
                />
                <div className="w-12 h-12 rounded-xl bg-[#141414] border border-[#242424] flex items-center justify-center">
                  {uploading ? (
                    <Loader2 size={20} className="text-white animate-spin" />
                  ) : (
                    <UploadCloud size={20} className="text-white" />
                  )}
                </div>
                <div>
                  <p className="text-sm font-semibold text-white">
                    {uploading ? "Processing & uploading..." : "Drop media or click to upload"}
                  </p>
                  <p className="text-xs text-neutral-500 mt-1">
                    PNG, JPG, WEBP, or animated GIF up to 10 MB
                  </p>
                </div>
              </label>

              <form
                onSubmit={handleAddExternal}
                className="p-6 rounded-2xl bg-[#0a0a0a] border border-[#202020] flex flex-col justify-between space-y-4"
              >
                <div>
                  <h2 className="text-sm font-bold text-white uppercase tracking-wider">
                    Register External Image URL
                  </h2>
                  <p className="text-xs text-neutral-500 mt-1">
                    Persistently save an external CDN or direct image link in My Uploads.
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    value={directUrl}
                    onChange={(e) => setDirectUrl(e.target.value)}
                    placeholder="https://cdn.example.com/banner.gif"
                    className="flex-1 px-3 py-2 rounded-lg bg-[#121216] border border-[#24242d] text-xs text-white outline-none"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-white text-black text-xs font-bold hover:bg-neutral-200 cursor-pointer shrink-0"
                  >
                    Register URL
                  </button>
                </div>
              </form>
            </div>

            {uploadsLoading ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-neutral-500">
                <Loader2 size={14} className="animate-spin" />
                <span>Loading uploaded assets...</span>
              </div>
            ) : uploads.length === 0 ? (
              <div className="p-10 rounded-2xl bg-[#0a0a0a] border border-[#202020] text-center text-xs text-neutral-500">
                No uploaded assets yet. Upload an image or register an external URL above.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {uploads.map((item) => (
                  <div
                    key={item.id}
                    className="rounded-xl bg-[#0c0c0f] border border-[#222228] overflow-hidden flex flex-col justify-between"
                  >
                    <div className="h-36 bg-[#131319] flex items-center justify-center overflow-hidden relative">
                      {item.broken ? (
                        <div className="flex flex-col items-center gap-1 text-[10px] text-amber-400">
                          <AlertCircle size={16} />
                          <span>Preview unavailable</span>
                        </div>
                      ) : (
                        <img
                          src={item.url}
                          alt={item.name}
                          onError={() =>
                            setUploads((prev) =>
                              prev.map((u) => (u.id === item.id ? { ...u, broken: true } : u))
                            )
                          }
                          className="w-full h-full object-contain"
                        />
                      )}
                    </div>
                    <div className="p-3 space-y-2">
                      <div>
                        <p className="text-xs font-bold text-white truncate">{item.name}</p>
                        <p className="text-[10px] text-neutral-500">
                          {item.size} &bull; {item.date}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleCopy(item.url)}
                          className="flex-1 py-1.5 rounded bg-[#16161d] hover:bg-[#1e1e28] text-[10px] text-white flex items-center justify-center gap-1 cursor-pointer"
                        >
                          {copiedUrl === item.url ? <Check size={11} /> : <Copy size={11} />}
                          <span>{copiedUrl === item.url ? "Copied" : "Copy URL"}</span>
                        </button>
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-1.5 rounded bg-[#16161d] hover:bg-[#1e1e28] text-neutral-300 hover:text-white"
                          title="Open direct URL"
                        >
                          <ExternalLink size={12} />
                        </a>
                        <button
                          type="button"
                          disabled={deletingId === item.id}
                          onClick={() => handleDeleteUpload(item)}
                          data-testid={`delete-upload-${item.id}`}
                          className="p-1.5 rounded bg-[#16161d] hover:bg-red-950/60 text-neutral-400 hover:text-red-400 disabled:opacity-40 cursor-pointer"
                          title="Delete asset"
                        >
                          {deletingId === item.id ? (
                            <Loader2 size={12} className="animate-spin" />
                          ) : (
                            <Trash2 size={12} />
                          )}
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {uploadsTotalPages > 1 && (
              <div className="flex items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  disabled={uploadsPage <= 1}
                  onClick={() => setUploadsPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1 rounded bg-[#111111] border border-[#242424] text-xs disabled:opacity-40 cursor-pointer"
                >
                  Prev
                </button>
                <span className="text-xs text-neutral-400">
                  Page {uploadsPage} of {uploadsTotalPages}
                </span>
                <button
                  type="button"
                  disabled={uploadsPage >= uploadsTotalPages}
                  onClick={() => setUploadsPage((p) => p + 1)}
                  className="px-3 py-1 rounded bg-[#111111] border border-[#242424] text-xs disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        )}

        {/* 3. SAVED PRESETS */}
        {activeTab === "presets" && (
          <div className="space-y-6">
            <form
              onSubmit={handleSavePreset}
              className="p-5 rounded-2xl bg-[#0a0a0a] border border-[#202020] space-y-3"
            >
              <div className="flex items-center gap-2 text-xs font-bold text-white uppercase tracking-wider">
                <Save size={14} />
                <span>Save Current Profile as Preset</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  required
                  value={newPresetName}
                  onChange={(e) => setNewPresetName(e.target.value)}
                  placeholder="Preset name (e.g. Neon Dark)"
                  className="px-3 py-2 rounded-lg bg-[#121216] border border-[#24242d] text-xs text-white outline-none"
                />
                <input
                  type="text"
                  value={newPresetDesc}
                  onChange={(e) => setNewPresetDesc(e.target.value)}
                  placeholder="Optional description"
                  className="px-3 py-2 rounded-lg bg-[#121216] border border-[#24242d] text-xs text-white outline-none"
                />
                <button
                  type="submit"
                  disabled={savingPreset}
                  className="px-4 py-2 rounded-lg bg-white text-black text-xs font-bold hover:bg-neutral-200 disabled:opacity-50 cursor-pointer"
                >
                  {savingPreset ? "Saving..." : "Save Preset"}
                </button>
              </div>
            </form>

            {presetsLoading ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-neutral-500">
                <Loader2 size={14} className="animate-spin" />
                <span>Loading saved presets...</span>
              </div>
            ) : presets.length === 0 ? (
              <div className="p-10 rounded-2xl bg-[#0a0a0a] border border-[#202020] text-center text-xs text-neutral-500">
                No saved presets yet. Save your current profile configuration above to reuse it anytime.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {presets.map((preset) => (
                  <div
                    key={preset.id}
                    className="p-4 rounded-xl bg-[#0c0c0f] border border-[#222228] space-y-3"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-sm font-bold text-white truncate">{preset.name}</h3>
                        {preset.description && (
                          <p className="text-xs text-neutral-400 mt-0.5 truncate">
                            {preset.description}
                          </p>
                        )}
                        <p className="text-[10px] text-neutral-500 mt-1">
                          Updated {formatDateTime(preset.updatedAt)}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#1b1b22]">
                      <button
                        type="button"
                        disabled={busyPresetId === preset.id}
                        onClick={() => handlePresetAction(preset, "apply")}
                        className="px-3 py-1.5 rounded bg-white text-black text-[10px] font-bold flex items-center gap-1 hover:bg-neutral-200 cursor-pointer disabled:opacity-50"
                      >
                        <Play size={10} />
                        <span>Apply</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyPresetId === preset.id}
                        onClick={() => handlePresetAction(preset, "update")}
                        className="px-2.5 py-1.5 rounded bg-[#16161d] hover:bg-[#1e1e28] text-[10px] text-neutral-200 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw size={10} />
                        <span>Update</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyPresetId === preset.id}
                        onClick={() => handlePresetAction(preset, "duplicate")}
                        className="px-2.5 py-1.5 rounded bg-[#16161d] hover:bg-[#1e1e28] text-[10px] text-neutral-200 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <CopyPlus size={10} />
                        <span>Duplicate</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyPresetId === preset.id}
                        onClick={() => handlePresetAction(preset, "delete")}
                        className="ml-auto p-1.5 rounded bg-[#16161d] hover:bg-red-950/60 text-neutral-400 hover:text-red-400 cursor-pointer disabled:opacity-50"
                        title="Delete preset"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 4. HISTORY */}
        {activeTab === "history" && (
          <div className="space-y-4">
            {historyLoading ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-neutral-500">
                <Loader2 size={14} className="animate-spin" />
                <span>Loading configuration history...</span>
              </div>
            ) : historyItems.length === 0 ? (
              <div className="p-10 rounded-2xl bg-[#0a0a0a] border border-[#202020] text-center text-xs text-neutral-500">
                No configuration or preset activity recorded yet.
              </div>
            ) : (
              <div className="space-y-2">
                {historyItems.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-3.5 rounded-xl bg-[#0c0c0f] border border-[#222228] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="px-1.5 py-0.5 rounded bg-white/10 text-[9px] font-bold text-white uppercase">
                          {entry.actionType.replace(/_/g, " ")}
                        </span>
                        {entry.presetName && (
                          <span className="text-xs font-semibold text-white truncate">
                            {entry.presetName}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-neutral-400 truncate">{entry.summary}</p>
                      <p className="text-[10px] text-neutral-500 flex items-center gap-1">
                        <Clock size={10} />
                        <span>{new Date(entry.createdAt).toLocaleString()}</span>
                      </p>
                    </div>
                    {entry.canRestore && (
                      <button
                        type="button"
                        disabled={restoringId === entry.id}
                        onClick={() => handleRestoreHistory(entry)}
                        className="px-3 py-1.5 rounded-lg bg-[#16161d] hover:bg-white hover:text-black border border-[#2a2a34] text-[10px] font-bold text-white flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors disabled:opacity-50"
                      >
                        {restoringId === entry.id ? (
                          <Loader2 size={11} className="animate-spin" />
                        ) : (
                          <RotateCcw size={11} />
                        )}
                        <span>Restore</span>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {historyTotalPages > 1 && (
              <div className="flex items-center justify-center gap-2 pt-2">
                <button
                  type="button"
                  disabled={historyPage <= 1}
                  onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1 rounded bg-[#111111] border border-[#242424] text-xs disabled:opacity-40 cursor-pointer"
                >
                  Prev
                </button>
                <span className="text-xs text-neutral-400">
                  Page {historyPage} of {historyTotalPages}
                </span>
                <button
                  type="button"
                  disabled={historyPage >= historyTotalPages}
                  onClick={() => setHistoryPage((p) => p + 1)}
                  className="px-3 py-1 rounded bg-[#111111] border border-[#242424] text-xs disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </AccountLayout>
  );
};
