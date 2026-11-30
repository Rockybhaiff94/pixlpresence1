export interface GlowComputationInput {
  enabled: boolean;
  color: string;
  blurPx: number;
  strengthPct: number;
  contentSizePx: number;
}

export interface GlowComputationResult {
  active: boolean;
  effectiveBlurPx: number;
  sizeScale: number;
  perceptualStrength: number;
  dropShadowFilter: string | undefined;
  boxShadowLayers: string[];
}

export function hexToRgbaSafeGlow(hex: string | undefined, opacity: number): string {
  const safeOpacity = Math.max(0, Math.min(1, Number.isFinite(opacity) ? opacity : 1));
  const raw = (hex || "#ffffff").trim();
  if (!raw.startsWith("#")) return raw;
  const clean = raw.slice(1);
  const full =
    clean.length === 3
      ? clean
          .split("")
          .map((c) => c + c)
          .join("")
      : clean.slice(0, 6);
  if (full.length !== 6) return raw;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return raw;
  return `rgba(${r}, ${g}, ${b}, ${safeOpacity.toFixed(3)})`;
}

/**
 * Computes object-size-adaptive, perceptually balanced glow layers.
 * - Uses inner visual content size (`contentSizePx`, NOT container padding).
 * - Reference size = 24px (scale = 1.0).
 * - Keeps blur radius (`blurPx`) and strength (`strengthPct` 0..100) completely independent.
 */
export function computeAdaptiveGlow(input: GlowComputationInput): GlowComputationResult {
  const clampedStrength = Math.max(0, Math.min(100, Number.isFinite(input.strengthPct) ? input.strengthPct : 75));
  if (!input.enabled || clampedStrength <= 0) {
    return {
      active: false,
      effectiveBlurPx: 0,
      sizeScale: 1,
      perceptualStrength: 0,
      dropShadowFilter: undefined,
      boxShadowLayers: [],
    };
  }

  const safeContentSize = Math.max(12, Number.isFinite(input.contentSizePx) ? input.contentSizePx : 24);
  const rawScale = Math.pow(safeContentSize / 24, 0.72);
  const sizeScale = Math.max(0.75, Math.min(4.5, Math.round(rawScale * 1000) / 1000));

  const configuredBlur = Math.max(1, Math.min(80, Number.isFinite(input.blurPx) ? input.blurPx : 12));
  const effectiveBlurPx = Math.max(1, Math.round(configuredBlur * sizeScale * 10) / 10);

  // Perceptual curve so 50% produces a clearly visible medium-strong glow (~0.62)
  // without altering the object's own opacity or brightness.
  const norm = clampedStrength / 100;
  const perceptualStrength = Math.pow(norm, 0.7);

  const coreBlur = Math.max(1, Math.round(effectiveBlurPx * 0.35 * 10) / 10);
  const midBlur = effectiveBlurPx;
  const haloBlur = Math.max(2, Math.round(effectiveBlurPx * 1.65 * 10) / 10);

  const coreAlpha = Math.min(1, 0.92 * perceptualStrength);
  const midAlpha = Math.min(0.95, 0.68 * perceptualStrength);
  const haloAlpha = Math.min(0.65, 0.42 * perceptualStrength);

  const dropShadowLayers: string[] = [
    `drop-shadow(0 0 ${coreBlur}px ${hexToRgbaSafeGlow(input.color, coreAlpha)})`,
    `drop-shadow(0 0 ${midBlur}px ${hexToRgbaSafeGlow(input.color, midAlpha)})`,
  ];
  if (clampedStrength >= 20) {
    dropShadowLayers.push(
      `drop-shadow(0 0 ${haloBlur}px ${hexToRgbaSafeGlow(input.color, haloAlpha)})`
    );
  }

  const boxShadowLayers: string[] = [
    `0 0 ${coreBlur}px ${hexToRgbaSafeGlow(input.color, coreAlpha * 0.9)}`,
    `0 0 ${midBlur}px ${hexToRgbaSafeGlow(input.color, midAlpha * 0.85)}`,
  ];
  if (clampedStrength >= 20) {
    boxShadowLayers.push(
      `0 0 ${haloBlur}px ${hexToRgbaSafeGlow(input.color, haloAlpha * 0.75)}`
    );
  }

  return {
    active: true,
    effectiveBlurPx,
    sizeScale,
    perceptualStrength,
    dropShadowFilter: dropShadowLayers.join(" "),
    boxShadowLayers,
  };
}
