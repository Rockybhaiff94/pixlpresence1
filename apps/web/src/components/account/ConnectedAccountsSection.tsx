"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Link2,
  Plus,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import { apiFetch, getApiBaseUrl, getStoredToken } from "@/lib/api";
import { PLATFORMS, PlatformDef, PlatformIcon, formatPlatformUrl } from "@/components/links/PlatformIcons";

export interface ConnectedAccountItem {
  id: string;
  provider: string;
  connectionType: "OAUTH" | "CUSTOM_URL";
  providerAccountId: string | null;
  username: string;
  displayName: string | null;
  profileUrl: string | null;
  avatarUrl: string | null;
  displayOnProfile: boolean;
  metadata?: {
    customPlatformName?: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface OAuthProviderStatus {
  id: string;
  name: string;
  oauthAvailable: boolean;
}

export const ConnectedAccountsSection: React.FC = () => {
  const [accounts, setAccounts] = useState<ConnectedAccountItem[]>([]);
  const [providers, setProviders] = useState<OAuthProviderStatus[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [selectedCustomPlatform, setSelectedCustomPlatform] = useState<PlatformDef>(
    () => PLATFORMS.find((p) => p.id === "instagram") || PLATFORMS[0]
  );
  const [customPlatformName, setCustomPlatformName] = useState("");
  const [customUsername, setCustomUsername] = useState("");
  const [customUrl, setCustomUrl] = useState("");
  const [submittingCustom, setSubmittingCustom] = useState(false);
  const [customError, setCustomError] = useState<string | null>(null);

  const [confirmDisconnectId, setConfirmDisconnectId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadConnections = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch("/api/connections", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setAccounts(Array.isArray(data.accounts) ? data.accounts : []);
        setProviders(Array.isArray(data.providers) ? data.providers : []);
      }
    } catch {
      // ignore load error
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadConnections();
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      const connected = params.get("connected");
      const connErr = params.get("connectionError");
      if (connected) {
        setBanner({ type: "success", text: `Successfully connected ${connected}.` });
      } else if (connErr) {
        setBanner({ type: "error", text: `Authorization failed: ${connErr}` });
      }
    }
  }, [loadConnections]);

  const handleStartOAuth = (providerId: string) => {
    const token = getStoredToken();
    const base = getApiBaseUrl();
    const url = token
      ? `${base}/api/connections/oauth/${encodeURIComponent(providerId)}?token=${encodeURIComponent(token)}`
      : `${base}/api/connections/oauth/${encodeURIComponent(providerId)}`;
    window.location.href = url;
  };

  const handleToggleDisplayOnProfile = async (acc: ConnectedAccountItem) => {
    setBusyId(acc.id);
    try {
      const res = await apiFetch(`/api/connections/${encodeURIComponent(acc.id)}`, {
        method: "PATCH",
        body: JSON.stringify({ displayOnProfile: !acc.displayOnProfile }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.account) {
          setAccounts((prev) => prev.map((a) => (a.id === acc.id ? data.account : a)));
        }
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDisconnect = async (id: string) => {
    setBusyId(id);
    try {
      const res = await apiFetch(`/api/connections/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setAccounts((prev) => prev.filter((a) => a.id !== id));
        setConfirmDisconnectId(null);
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleAddCustomLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setCustomError(null);
    const resolvedUrl = formatPlatformUrl(selectedCustomPlatform, customUrl);
    if (!resolvedUrl || (!resolvedUrl.startsWith("https://") && !resolvedUrl.startsWith("http://"))) {
      setCustomError("Please enter a valid https:// or http:// profile URL.");
      return;
    }

    setSubmittingCustom(true);
    try {
      const res = await apiFetch("/api/connections/custom", {
        method: "POST",
        body: JSON.stringify({
          provider: selectedCustomPlatform.id,
          customPlatformName:
            selectedCustomPlatform.id === "globe" ? customPlatformName.trim() : undefined,
          username: customUsername.trim() || undefined,
          profileUrl: resolvedUrl,
          displayOnProfile: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setCustomError(data.error || "Failed to add custom link.");
        return;
      }
      if (data.account) {
        setAccounts((prev) => [...prev, data.account]);
      }
      setCustomUsername("");
      setCustomUrl("");
      setCustomPlatformName("");
      setLinkModalOpen(false);
    } catch {
      setCustomError("Network error while adding custom link.");
    } finally {
      setSubmittingCustom(false);
    }
  };

  return (
    <section
      className="p-5 sm:p-6 rounded-2xl bg-[#0c0c0e] border border-[#1d1d24] space-y-5"
      data-testid="connected-accounts-section"
    >
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[#191921]">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Link2 size={16} className="text-neutral-300" />
            <h2 className="text-base font-bold text-white font-sans">Connected Accounts</h2>
          </div>
          <p className="text-xs text-neutral-400 font-sans">
            Connect supported accounts via official authorization or add custom profile links.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setCustomError(null);
            setLinkModalOpen(true);
          }}
          data-testid="link-account-btn"
          className="px-4 py-2 rounded-xl bg-white hover:bg-neutral-200 text-black text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
        >
          <Plus size={14} />
          <span>Link Account</span>
        </button>
      </div>

      {banner && (
        <div
          className={`p-3 rounded-xl border text-xs flex items-center justify-between gap-2 ${
            banner.type === "success"
              ? "bg-emerald-950/35 border-emerald-800/50 text-emerald-200"
              : "bg-red-950/35 border-red-800/50 text-red-200"
          }`}
        >
          <div className="flex items-center gap-2">
            {banner.type === "success" ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
            <span>{banner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="p-0.5 hover:text-white cursor-pointer"
          >
            <X size={13} />
          </button>
        </div>
      )}

      {/* Connected Account Cards */}
      {loading ? (
        <div className="py-8 flex items-center justify-center gap-2 text-xs text-neutral-500">
          <RefreshCw size={14} className="animate-spin" />
          <span>Loading connected accounts...</span>
        </div>
      ) : accounts.length === 0 ? (
        <div className="py-8 px-4 rounded-xl bg-[#111115] border border-[#1d1d25] text-center space-y-2">
          <p className="text-xs font-semibold text-neutral-300">No connected accounts yet</p>
          <p className="text-[11px] text-neutral-500 font-sans">
            Click &ldquo;Link Account&rdquo; to authorize a supported platform or add a custom profile URL.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {accounts.map((acc) => {
            const matchedPlatform = PLATFORMS.find((p) => p.id === acc.provider.toLowerCase());
            const platformLabel =
              acc.metadata?.customPlatformName || matchedPlatform?.name || acc.provider;
            const isManual = acc.connectionType === "CUSTOM_URL";
            const isConfirming = confirmDisconnectId === acc.id;

            return (
              <div
                key={acc.id}
                data-testid={`connected-account-card-${acc.id}`}
                className="rounded-xl bg-[#111115] border border-[#22222a] p-4 space-y-3.5"
              >
                {/* Top row: Icon + Username/Platform + Disconnect X */}
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#18181f] border border-[#282832] flex items-center justify-center shrink-0">
                      <PlatformIcon
                        id={acc.provider}
                        className="w-6 h-6"
                        color={matchedPlatform?.brandColor}
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-sm font-bold text-white truncate font-sans">
                          {acc.username}
                        </span>
                        {isManual ? (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-400 border border-neutral-700 font-semibold">
                            Manual · Not Verified
                          </span>
                        ) : (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold inline-flex items-center gap-1">
                            <ShieldCheck size={9} />
                            Authorized
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-[11px] text-neutral-400 font-sans">
                        <span>{platformLabel}</span>
                        {acc.profileUrl && (
                          <a
                            href={acc.profileUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-0.5 text-neutral-500 hover:text-white"
                            title="Open profile URL"
                          >
                            <ExternalLink size={10} />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setConfirmDisconnectId(isConfirming ? null : acc.id)}
                    aria-label={`Disconnect ${platformLabel}`}
                    data-testid={`disconnect-account-btn-${acc.id}`}
                    className="p-1.5 rounded-lg text-neutral-500 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                  >
                    <X size={15} />
                  </button>
                </div>

                {/* Confirmation Prompt */}
                {isConfirming && (
                  <div className="p-2.5 rounded-lg bg-[#191416] border border-red-900/50 flex items-center justify-between gap-2 text-xs">
                    <span className="text-red-200 font-sans">
                      Disconnect {platformLabel}?
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setConfirmDisconnectId(null)}
                        className="px-2 py-1 rounded bg-[#222229] text-neutral-300 text-[11px] cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busyId === acc.id}
                        onClick={() => handleDisconnect(acc.id)}
                        data-testid={`confirm-disconnect-${acc.id}`}
                        className="px-2.5 py-1 rounded bg-red-600 hover:bg-red-500 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                      >
                        Disconnect
                      </button>
                    </div>
                  </div>
                )}

                {/* Independent Settings */}
                <div className="pt-2.5 border-t border-[#1c1c24] space-y-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-neutral-200 font-sans">
                      Display on profile
                    </span>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={acc.displayOnProfile}
                      disabled={busyId === acc.id}
                      onClick={() => handleToggleDisplayOnProfile(acc)}
                      data-testid={`toggle-display-profile-${acc.id}`}
                      className={`w-10 h-5.5 flex items-center rounded-full p-0.5 transition-colors cursor-pointer ${
                        acc.displayOnProfile
                          ? "bg-white justify-end"
                          : "bg-[#262630] justify-start"
                      }`}
                    >
                      <span
                        className={`w-4 h-4 rounded-full transition-transform ${
                          acc.displayOnProfile ? "bg-black" : "bg-neutral-400"
                        }`}
                      />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Link Account Modal */}
      {linkModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          data-testid="link-account-modal"
        >
          <div className="w-full max-w-2xl bg-[#0c0c0e] border border-[#24242d] rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[88vh]">
            <div className="px-5 py-4 border-b border-[#1c1c24] flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white font-sans">Link Account</h3>
                <p className="text-[11px] text-neutral-400 font-sans">
                  Authorize an official account or add a manual custom URL.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLinkModalOpen(false)}
                className="p-1.5 rounded-lg text-neutral-400 hover:text-white hover:bg-white/10 cursor-pointer"
                aria-label="Close Link Account modal"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto space-y-5">
              {/* Official Authorization Providers */}
              <div className="space-y-2.5">
                <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                  Official Account Authorization
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {providers.map((p) => {
                    const def = PLATFORMS.find((pl) => pl.id === p.id);
                    return (
                      <div
                        key={p.id}
                        className="p-3 rounded-xl bg-[#141416] border border-[#24242d] flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-8 h-8 rounded-lg bg-[#0c0c0e] border border-[#26262e] flex items-center justify-center shrink-0">
                            <PlatformIcon
                              id={p.id}
                              className="w-5 h-5"
                              color={def?.brandColor}
                            />
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white truncate font-sans">
                              {p.name}
                            </div>
                            <div className="text-[10px] text-neutral-500 font-sans">
                              {p.oauthAvailable ? "Official OAuth" : "OAuth not configured"}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={!p.oauthAvailable}
                          onClick={() => handleStartOAuth(p.id)}
                          data-testid={`oauth-connect-${p.id}`}
                          className="px-3 py-1.5 rounded-lg bg-white hover:bg-neutral-200 text-black text-[11px] font-bold cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed shrink-0"
                        >
                          Connect
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Add Custom Link */}
              <form
                onSubmit={handleAddCustomLink}
                className="space-y-3.5 pt-4 border-t border-[#1c1c24]"
                data-testid="custom-link-form"
              >
                <div className="flex items-center justify-between">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-neutral-400">
                    Add Custom Link (Manual · Not Verified)
                  </div>
                </div>

                {/* Platform Grid with corrected brand colors */}
                <div className="grid grid-cols-6 sm:grid-cols-9 gap-1.5">
                  {PLATFORMS.map((platform) => {
                    const isSelected = selectedCustomPlatform.id === platform.id;
                    return (
                      <button
                        key={platform.id}
                        type="button"
                        onClick={() => setSelectedCustomPlatform(platform)}
                        title={platform.name}
                        data-testid={`custom-platform-tile-${platform.id}`}
                        className={`h-10 rounded-lg border flex items-center justify-center p-1.5 cursor-pointer transition-all ${
                          isSelected
                            ? "bg-[#1c1c26] border-white"
                            : "bg-[#141416] border-[#26262e] hover:border-neutral-500"
                        }`}
                      >
                        <PlatformIcon
                          id={platform.id}
                          className="w-5 h-5"
                          color={platform.brandColor}
                        />
                      </button>
                    );
                  })}
                </div>

                {customError && (
                  <div className="p-2.5 rounded-lg bg-red-950/40 border border-red-900/50 text-xs text-red-200 flex items-center gap-2">
                    <AlertCircle size={13} />
                    <span>{customError}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {selectedCustomPlatform.id === "globe" && (
                    <div className="sm:col-span-2">
                      <label className="text-[10px] text-neutral-400 block mb-1">
                        Custom Platform Name
                      </label>
                      <input
                        type="text"
                        value={customPlatformName}
                        onChange={(e) => setCustomPlatformName(e.target.value)}
                        placeholder="e.g. Portfolio"
                        className="w-full px-3 py-2 rounded-lg bg-[#141416] border border-[#26262e] text-xs text-white outline-none focus:border-white/50"
                      />
                    </div>
                  )}
                  <div>
                    <label className="text-[10px] text-neutral-400 block mb-1">
                      Username / Handle
                    </label>
                    <input
                      type="text"
                      value={customUsername}
                      onChange={(e) => setCustomUsername(e.target.value)}
                      placeholder={selectedCustomPlatform.placeholder}
                      data-testid="custom-link-username-input"
                      className="w-full px-3 py-2 rounded-lg bg-[#141416] border border-[#26262e] text-xs text-white outline-none focus:border-white/50"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-neutral-400 block mb-1">
                      Public Profile URL
                    </label>
                    <input
                      type="text"
                      value={customUrl}
                      onChange={(e) => setCustomUrl(e.target.value)}
                      placeholder={
                        selectedCustomPlatform.prefix !== "https://"
                          ? `${selectedCustomPlatform.prefix}${selectedCustomPlatform.placeholder}`
                          : selectedCustomPlatform.placeholder
                      }
                      data-testid="custom-link-url-input"
                      className="w-full px-3 py-2 rounded-lg bg-[#141416] border border-[#26262e] text-xs text-white outline-none focus:border-white/50"
                      required
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[10px] text-neutral-500 font-sans">
                    Manually added links are clearly labeled as not OAuth-verified.
                  </span>
                  <button
                    type="submit"
                    disabled={submittingCustom}
                    data-testid="submit-custom-link-btn"
                    className="px-4 py-2 rounded-xl bg-white hover:bg-neutral-200 text-black text-xs font-bold cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    {submittingCustom ? "Adding..." : "Add Custom Link"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
