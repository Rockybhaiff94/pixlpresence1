export interface UniversalRpcPresenceInput {
  hasActivity?: boolean;
  status?: string | null;
  activitySource?: string | null;
  type?: number | string | null;
  activityType?: number | string | null;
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
  buttons?: Array<{ label: string; url?: string | null }> | null;
}

export interface UniversalRpcViewModel {
  numericType: number;
  isListening: boolean;
  appName: string;
  heading: string;
  title: string;
  details: string;
  state: string;
  hasTimestamps: boolean;
  hasProgress: boolean;
  hasStartOnly: boolean;
  hasEndOnly: boolean;
  progressPct: number;
  elapsedLabel: string;
  totalLabel: string;
  remainingLabel: string;
  timerSummaryLabel: string;
}

const NON_GAME_APP_PATTERN =
  /^(google chrome|chrome|firefox|mozilla firefox|microsoft edge|edge|safari|brave|arc|opera|vivaldi|visual studio code|vs code|code|cursor|windsurf|figma|adobe photoshop|photoshop|premiere pro|after effects|obs studio|obs|notion|slack|discord|terminal|iterm2?|powershell|spotify|apple music|tidal|vlc)$/i;

export function parseRpcTimestampMs(raw: string | number | null | undefined): number {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    return raw < 1e12 ? raw * 1000 : raw;
  }
  if (typeof raw === "string" && raw.trim()) {
    const asNum = Number(raw);
    if (Number.isFinite(asNum) && asNum > 0) {
      return asNum < 1e12 ? asNum * 1000 : asNum;
    }
    const parsed = Date.parse(raw);
    return Number.isFinite(parsed) ? parsed : NaN;
  }
  return NaN;
}

export function formatRpcDuration(secTotal: number, forceHours = false): string {
  const s = Math.max(0, Math.floor(secTotal));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  if (h > 0 || forceHours) {
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
  }
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

export function resolveNumericActivityType(
  rawType: number | string | null | undefined,
  appName: string
): number {
  if (typeof rawType === "number" && Number.isFinite(rawType)) {
    return rawType;
  }
  if (typeof rawType === "string") {
    const normalized = rawType.trim().toLowerCase();
    if (normalized === "streaming" || normalized === "1") return 1;
    if (normalized === "listening" || normalized === "2") return 2;
    if (normalized === "watching" || normalized === "3") return 3;
    if (normalized === "competing" || normalized === "5") return 5;
    if (normalized === "playing" || normalized === "0") return 0;
  }
  if (/^(spotify|apple music|tidal|soundcloud|youtube music)$/i.test(appName.trim())) {
    return 2;
  }
  return 0;
}

export function resolveUniversalRpcViewModel(
  live: UniversalRpcPresenceInput,
  nowMs: number
): UniversalRpcViewModel {
  const appName = (live.appName || live.name || "").trim();
  const numericType = resolveNumericActivityType(live.type ?? live.activityType, appName);
  const isListening = numericType === 2;

  let heading: string;
  if (numericType === 1) {
    heading = `Streaming ${appName || "Live"}`;
  } else if (numericType === 2) {
    heading = `Listening to ${appName || "Music"}`;
  } else if (numericType === 3) {
    heading = `Watching ${appName || "Video"}`;
  } else if (numericType === 5) {
    heading = `Competing in ${appName || "Match"}`;
  } else if (appName && NON_GAME_APP_PATTERN.test(appName)) {
    heading = `Using ${appName}`;
  } else {
    heading = `Playing ${appName || "a Game"}`;
  }

  const partyArr = live.party?.size;
  const partyText =
    Array.isArray(partyArr) && partyArr.length >= 2
      ? ` (${partyArr[0]} of ${partyArr[1]})`
      : live.partySize && live.partyMax
        ? ` (${live.partySize} of ${live.partyMax})`
        : "";

  const rawDetails = (live.details || "").trim();
  const rawState = (live.state || "").trim();

  // For Listening activities (e.g. Spotify), the heading already identifies the app ("Listening to Spotify"),
  // so the primary title line shows the track name (details) and the subtitle shows artists (state).
  const title = isListening && rawDetails ? rawDetails : appName || rawDetails || "Active Application";
  const details =
    isListening && rawDetails
      ? rawState
        ? rawState.replace(/;\s*/g, ", ")
        : ""
      : rawDetails;
  const state =
    isListening && rawDetails
      ? partyText.trim()
      : rawState
        ? `${rawState}${partyText}`
        : partyText.trim();

  const startMs = parseRpcTimestampMs(live.timestamps?.start ?? live.startTimestamp);
  const endMs = parseRpcTimestampMs(live.timestamps?.end ?? live.endTimestamp);
  const hasStart = Number.isFinite(startMs) && startMs > 0;
  const hasEnd = Number.isFinite(endMs) && endMs > 0;
  const hasProgress = hasStart && hasEnd && endMs > startMs;
  const hasStartOnly = hasStart && !hasProgress;
  const hasEndOnly = hasEnd && !hasStart;

  const clampedNow = hasProgress ? Math.min(Math.max(nowMs, startMs), endMs) : nowMs;
  const elapsedSec = hasStart ? Math.max(0, Math.floor((clampedNow - startMs) / 1000)) : 0;
  const totalSec = hasProgress ? Math.max(1, Math.floor((endMs - startMs) / 1000)) : 0;
  const remainingSec = hasEnd ? Math.max(0, Math.floor((endMs - nowMs) / 1000)) : 0;
  const progressPct = hasProgress
    ? Math.max(0, Math.min(100, ((clampedNow - startMs) / (endMs - startMs)) * 100))
    : 0;

  const elapsedLabel = hasStart ? formatRpcDuration(elapsedSec, hasStartOnly) : "";
  const totalLabel = hasProgress ? formatRpcDuration(totalSec, false) : "";
  const remainingLabel = hasEnd ? `${formatRpcDuration(remainingSec)} left` : "";
  const timerSummaryLabel = hasProgress
    ? `${elapsedLabel} / ${totalLabel}`
    : hasEndOnly && endMs > nowMs
      ? remainingLabel
      : hasStartOnly
        ? elapsedLabel
        : "";

  return {
    numericType,
    isListening,
    appName,
    heading,
    title,
    details,
    state,
    hasTimestamps: hasStart || hasEnd,
    hasProgress,
    hasStartOnly,
    hasEndOnly,
    progressPct,
    elapsedLabel,
    totalLabel,
    remainingLabel,
    timerSummaryLabel,
  };
}
