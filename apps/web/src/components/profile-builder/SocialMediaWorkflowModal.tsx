"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Globe,
  Link2,
  Plus,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";
import {
  PLATFORMS,
  PlatformDef,
  PlatformIcon,
  formatPlatformUrl,
} from "@/components/links/PlatformIcons";
import { extractSocialHandle, sanitizeSocialUrl } from "@/components/studio/socialsEngine";
import { isValidUrlOrEmpty } from "./componentRegistry";

export interface ConnectedSocialOption {
  id: string;
  platform: string;
  label: string;
  url: string;
  handle: string;
  sourceType: "oauth-connected" | "saved-link";
  iconColor?: string;
}

export interface SocialWorkflowConfirmPayload {
  platform: string;
  url: string;
  label: string;
  iconColor: string;
  sourceType: "oauth-connected" | "saved-link" | "manual-link";
}

export function findMatchingConnectedOptions(
  platformId: string,
  connectedOptions: ConnectedSocialOption[]
): ConnectedSocialOption[] {
  const norm = platformId.toLowerCase().trim();
  return connectedOptions.filter((opt) => {
    const optPlatform = (opt.platform || "").toLowerCase().trim();
    if (optPlatform === norm) return true;
    if (norm === "x" && optPlatform === "twitter") return true;
    if (norm === "twitter" && optPlatform === "x") return true;
    const lowerUrl = (opt.url || "").toLowerCase();
    if (norm === "x" && (lowerUrl.includes("x.com/") || lowerUrl.includes("twitter.com/"))) {
      return true;
    }
    return Boolean(norm !== "globe" && lowerUrl.includes(`${norm}.`));
  });
}

interface SocialMediaWorkflowModalProps {
  isOpen: boolean;
  onClose: () => void;
  connectedOptions: ConnectedSocialOption[];
  onConfirmAdd: (payload: SocialWorkflowConfirmPayload) => void;
  onSaveManualLink?: (payload: {
    platform: string;
    url: string;
    label: string;
    color: string;
  }) => Promise<void> | void;
}

export const SocialMediaWorkflowModal: React.FC<SocialMediaWorkflowModalProps> = ({
  isOpen,
  onClose,
  connectedOptions,
  onConfirmAdd,
  onSaveManualLink,
}) => {
  const [search, setSearch] = useState("");
  const [selectedPlatformId, setSelectedPlatformId] = useState<string | null>(null);
  const [forceManual, setForceManual] = useState(false);
  const [selectedAccountId, setSelectedAccountId] = useState<string>("");
  const [manualPlatformId, setManualPlatformId] = useState<string>("instagram");
  const [manualUrl, setManualUrl] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setSearch("");
    setSelectedPlatformId(null);
    setForceManual(false);
    setSelectedAccountId("");
    setManualUrl("");
    setError(null);
    setSaving(false);
  }, [isOpen]);

  const activePlatform: PlatformDef | null = useMemo(() => {
    if (!selectedPlatformId) return null;
    return PLATFORMS.find((p) => p.id === selectedPlatformId) || null;
  }, [selectedPlatformId]);

  const manualPlatformDef: PlatformDef = useMemo(() => {
    return (
      PLATFORMS.find((p) => p.id === manualPlatformId) ||
      PLATFORMS.find((p) => p.id === "globe") ||
      PLATFORMS[0]
    );
  }, [manualPlatformId]);

  const matchingAccounts = useMemo(() => {
    if (!selectedPlatformId) return [];
    return findMatchingConnectedOptions(selectedPlatformId, connectedOptions);
  }, [connectedOptions, selectedPlatformId]);

  useEffect(() => {
    if (matchingAccounts.length > 0) {
      setSelectedAccountId(matchingAccounts[0].id);
    } else {
      setSelectedAccountId("");
    }
  }, [matchingAccounts]);

  const filteredPlatforms = useMemo(() => {
    const q = search.trim().toLowerCase();
    return PLATFORMS.filter((p) => p.id !== "globe").filter((p) =>
      q ? p.name.toLowerCase().includes(q) || p.id.toLowerCase().includes(q) : true
    );
  }, [search]);

  if (!isOpen) return null;

  const handleSelectPlatform = (platform: PlatformDef) => {
    setSelectedPlatformId(platform.id);
    setManualPlatformId(platform.id);
    setForceManual(false);
    setManualUrl("");
    setError(null);
  };

  const handleAddConnected = () => {
    if (!activePlatform) return;
    const chosen =
      matchingAccounts.find((a) => a.id === selectedAccountId) || matchingAccounts[0];
    if (!chosen) return;
    onConfirmAdd({
      platform: activePlatform.id,
      url: chosen.url,
      label: chosen.label || activePlatform.name,
      iconColor: chosen.iconColor || activePlatform.brandColor,
      sourceType: chosen.sourceType,
    });
    onClose();
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const formatted = formatPlatformUrl(manualPlatformDef, manualUrl);
    const safeUrl = sanitizeSocialUrl(formatted);
    if (!manualUrl.trim() || safeUrl === "#" || !isValidUrlOrEmpty(safeUrl)) {
      setError("Please enter a valid profile URL or username.");
      return;
    }

    setSaving(true);
    try {
      await onSaveManualLink?.({
        platform: manualPlatformDef.id,
        url: safeUrl,
        label: manualPlatformDef.name,
        color: manualPlatformDef.brandColor,
      });
      onConfirmAdd({
        platform: manualPlatformDef.id,
        url: safeUrl,
        label: manualPlatformDef.name,
        iconColor: manualPlatformDef.brandColor,
        sourceType: "manual-link",
      });
      onClose();
    } catch (err: any) {
      setError(err?.message || "Failed to save social link.");
    } finally {
      setSaving(false);
    }
  };

  const showConnectedStep = Boolean(
    activePlatform && matchingAccounts.length > 0 && !forceManual
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
      data-testid="social-media-workflow-modal"
    >
      <div className="w-full max-w-2xl bg-[#0c0c0e] border border-[#24242d] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#1c1c24] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            {activePlatform ? (
              <button
                type="button"
                onClick={() => {
                  setSelectedPlatformId(null);
                  setForceManual(false);
                  setError(null);
                }}
                className="p-1.5 rounded-lg bg-[#141418] border border-[#26262e] text-neutral-300 hover:text-white cursor-pointer"
                aria-label="Back to platforms"
                data-testid="social-workflow-back-btn"
              >
                <ArrowLeft size={14} />
              </button>
            ) : (
              <div className="w-8 h-8 rounded-lg bg-[#141418] border border-[#26262e] flex items-center justify-center text-white shrink-0">
                <Link2 size={15} />
              </div>
            )}
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-white truncate">
                {activePlatform
                  ? `Add ${activePlatform.name}`
                  : "Select Social Media Platform"}
              </h2>
              <p className="text-[11px] text-neutral-400 truncate">
                {activePlatform
                  ? showConnectedStep
                    ? "Connected account detected — confirm to add one independent badge."
                    : "Enter your profile URL to save and add one independent badge."
                  : "Choose a platform first to check connected accounts or enter a URL."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
            aria-label="Close social selector"
            data-testid="social-workflow-close-btn"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4">
          {!activePlatform ? (
            <>
              <div className="flex items-center gap-2 bg-[#141416] border border-[#26262e] focus-within:border-white/40 rounded-xl px-3 py-2">
                <Search size={14} className="text-neutral-500 shrink-0" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search platforms (Instagram, YouTube, Discord, X...)"
                  className="w-full bg-transparent text-xs text-white placeholder:text-neutral-500 outline-none"
                  data-testid="social-workflow-search"
                />
              </div>

              <div className="grid grid-cols-5 sm:grid-cols-8 gap-2">
                {filteredPlatforms.map((platform) => {
                  const hasConnected =
                    findMatchingConnectedOptions(platform.id, connectedOptions).length > 0;
                  return (
                    <button
                      key={platform.id}
                      type="button"
                      onClick={() => handleSelectPlatform(platform)}
                      title={platform.name}
                      aria-label={`Select ${platform.name}`}
                      data-testid={`social-workflow-tile-${platform.id}`}
                      className={`relative w-full h-11 rounded-xl border transition-all flex items-center justify-center p-1.5 cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                        hasConnected
                          ? "bg-[#171720] border-white/35 hover:border-white/70"
                          : "bg-[#141416] border-[#26262e] hover:border-neutral-400 hover:bg-[#1c1c22]"
                      }`}
                    >
                      <PlatformIcon
                        id={platform.id}
                        className="w-6 h-6 group-hover:scale-110 transition-transform"
                        color={platform.brandColor}
                      />
                      {hasConnected && (
                        <span
                          className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-emerald-400"
                          title="Account available"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => {
                  const customGlobe =
                    PLATFORMS.find((p) => p.id === "globe") || PLATFORMS[PLATFORMS.length - 1];
                  handleSelectPlatform(customGlobe);
                }}
                data-testid="social-workflow-tile-globe"
                className="w-full p-3 rounded-xl bg-[#141416] border border-[#26262e] hover:border-neutral-400 hover:bg-[#1c1c22] transition-all flex items-center gap-3 text-left cursor-pointer"
              >
                <div className="w-9 h-9 rounded-lg bg-[#1d1d24] border border-[#2c2c35] flex items-center justify-center text-white shrink-0">
                  <Globe size={18} />
                </div>
                <div>
                  <div className="text-xs font-semibold text-white">Custom URL</div>
                  <div className="text-[11px] text-neutral-400">
                    Add a custom website or choose a platform from the dropdown
                  </div>
                </div>
              </button>
            </>
          ) : showConnectedStep ? (
            /* CASE A: Account Already Connected / Saved */
            <div className="space-y-4" data-testid="social-workflow-connected-step">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-neutral-300">
                  Available {activePlatform.name} Account{matchingAccounts.length > 1 ? "s" : ""} (
                  {matchingAccounts.length})
                </span>
              </div>

              <div className="space-y-2">
                {matchingAccounts.map((acc) => {
                  const isSelected = selectedAccountId === acc.id;
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      onClick={() => setSelectedAccountId(acc.id)}
                      data-testid={`social-workflow-account-${acc.id}`}
                      className={`w-full p-3 rounded-xl border text-left transition-all flex items-center justify-between gap-3 cursor-pointer ${
                        isSelected
                          ? "bg-[#181822] border-white/60"
                          : "bg-[#141416] border-[#26262e] hover:border-neutral-500"
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-[#0c0c0e] border border-[#26262e] flex items-center justify-center shrink-0">
                          <PlatformIcon
                            id={activePlatform.id}
                            className="w-6 h-6"
                            color={acc.iconColor || activePlatform.brandColor}
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold text-white truncate">
                              {acc.handle || extractSocialHandle(acc.url, activePlatform.id, acc.label)}
                            </span>
                            <span
                              className={`text-[9px] px-1.5 py-0.5 rounded font-semibold shrink-0 inline-flex items-center gap-1 ${
                                acc.sourceType === "oauth-connected"
                                  ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                                  : "bg-white/10 text-neutral-300 border border-white/15"
                              }`}
                            >
                              {acc.sourceType === "oauth-connected" && <ShieldCheck size={9} />}
                              {acc.sourceType === "oauth-connected"
                                ? "Connected Account"
                                : "Saved Link"}
                            </span>
                          </div>
                          <div className="text-[11px] text-neutral-400 truncate font-mono">
                            {acc.url}
                          </div>
                        </div>
                      </div>
                      <div
                        className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                          isSelected
                            ? "bg-white border-white text-black"
                            : "border-neutral-600 text-transparent"
                        }`}
                      >
                        <Check size={12} />
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#1c1c24]">
                <button
                  type="button"
                  onClick={() => {
                    setForceManual(true);
                    setManualPlatformId(activePlatform.id);
                  }}
                  data-testid="social-workflow-switch-manual-btn"
                  className="text-xs text-neutral-400 hover:text-white underline cursor-pointer"
                >
                  Or enter a manual URL instead
                </button>
                <button
                  type="button"
                  onClick={handleAddConnected}
                  data-testid="social-workflow-add-connected-btn"
                  className="px-4 py-2 rounded-xl bg-white hover:bg-neutral-200 text-black text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus size={13} />
                  <span>Add to Profile</span>
                </button>
              </div>
            </div>
          ) : (
            /* CASE B: Manual Profile Link Creation */
            <form
              onSubmit={handleSaveManual}
              className="space-y-4"
              data-testid="social-workflow-manual-step"
            >
              {error && (
                <div className="p-2.5 rounded-xl bg-red-950/40 border border-red-900/50 flex items-center gap-2 text-xs text-red-200">
                  <AlertCircle size={14} className="shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold text-neutral-300 block">
                  Platform
                </label>
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-[#141416] border border-[#26262e] flex items-center justify-center shrink-0">
                    <PlatformIcon
                      id={manualPlatformDef.id}
                      className="w-6 h-6"
                      color={manualPlatformDef.brandColor}
                    />
                  </div>
                  <select
                    value={manualPlatformDef.id}
                    onChange={(e) => setManualPlatformId(e.target.value)}
                    data-testid="social-workflow-platform-select"
                    className="flex-1 bg-[#141416] border border-[#26262e] rounded-xl px-3 py-2.5 text-xs text-white outline-none focus:border-white/50"
                  >
                    {PLATFORMS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold text-neutral-300 block">
                  Profile URL
                </label>
                <input
                  type="text"
                  value={manualUrl}
                  onChange={(e) => setManualUrl(e.target.value)}
                  placeholder={
                    manualPlatformDef.prefix !== "https://"
                      ? `${manualPlatformDef.prefix}${manualPlatformDef.placeholder}`
                      : manualPlatformDef.placeholder
                  }
                  data-testid="social-workflow-url-input"
                  className="w-full px-3 py-2.5 bg-[#141416] border border-[#26262e] focus:border-white/50 rounded-xl text-xs text-white placeholder:text-neutral-600 outline-none font-mono"
                  autoFocus
                  required
                />
                {manualUrl.trim() && (
                  <p className="text-[10px] text-neutral-400">
                    Destination:{" "}
                    <span className="text-white font-mono">
                      {formatPlatformUrl(manualPlatformDef, manualUrl)}
                    </span>
                  </p>
                )}
              </div>

              <div className="text-[10px] text-neutral-500">
                Manual social links remain editable in Properties and are not marked as OAuth-verified.
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-[#1c1c24]">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-[#18181d] hover:bg-[#222229] text-neutral-300 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  data-testid="social-workflow-save-manual-btn"
                  className="px-4 py-2 rounded-xl bg-white hover:bg-neutral-200 text-black text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Plus size={13} />
                  <span>{saving ? "Saving..." : "Save and Add to Profile"}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
