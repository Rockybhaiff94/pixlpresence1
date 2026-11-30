import { prisma } from '@discord-rpc/database';

export interface AcquireInventoryInput {
  userId: string;
  sourceKey: string;
  name: string;
  assetType: 'template' | 'badge' | 'icon' | 'decoration' | 'gif' | 'asset' | string;
  previewUrl?: string | null;
  assetUrl?: string | null;
  creatorName?: string | null;
  acquisitionType: 'PURCHASED' | 'FREE';
  transactionId?: string | null;
  templateId?: string | null;
  uploadedAssetId?: string | null;
  metadata?: Record<string, unknown>;
}

/**
 * Idempotently records an owned asset/template in the user's Inventory.
 * Prevents duplicate ownership rows on concurrent or repeated acquisitions.
 */
export async function acquireInventoryItem(input: AcquireInventoryInput) {
  const cleanKey = input.sourceKey.trim().slice(0, 160);
  const metadataJson = JSON.stringify(input.metadata || {});

  return prisma.inventoryItem.upsert({
    where: {
      userId_sourceKey: {
        userId: input.userId,
        sourceKey: cleanKey,
      },
    },
    update: {
      ...(input.acquisitionType === 'PURCHASED' ? { acquisitionType: 'PURCHASED' } : {}),
      ...(input.transactionId ? { transactionId: input.transactionId } : {}),
      ...(input.previewUrl ? { previewUrl: input.previewUrl } : {}),
      ...(input.assetUrl ? { assetUrl: input.assetUrl } : {}),
    },
    create: {
      userId: input.userId,
      sourceKey: cleanKey,
      name: (input.name || 'Acquired Asset').trim().slice(0, 120),
      assetType: (input.assetType || 'asset').trim().slice(0, 32),
      previewUrl: input.previewUrl || null,
      assetUrl: input.assetUrl || null,
      creatorName: input.creatorName || 'Pixel.gg',
      acquisitionType: input.acquisitionType === 'PURCHASED' ? 'PURCHASED' : 'FREE',
      transactionId: input.transactionId || null,
      templateId: input.templateId || null,
      uploadedAssetId: input.uploadedAssetId || null,
      metadataJson,
    },
  });
}

export async function recordInventoryHistory(input: {
  userId: string;
  actionType:
    | 'PRESET_CREATED'
    | 'PRESET_APPLIED'
    | 'PRESET_UPDATED'
    | 'PRESET_DUPLICATED'
    | 'PRESET_DELETED'
    | 'PROFILE_SAVED'
    | 'PROFILE_RESTORED';
  presetId?: string | null;
  presetName?: string | null;
  summary?: string | null;
  snapshotJson?: string | null;
}) {
  return prisma.inventoryHistoryEvent.create({
    data: {
      userId: input.userId,
      actionType: input.actionType,
      presetId: input.presetId || null,
      presetName: input.presetName ? input.presetName.slice(0, 120) : null,
      summary: input.summary ? input.summary.slice(0, 240) : null,
      snapshotJson: input.snapshotJson || null,
    },
  });
}

export function validateProfileDesignConfigPayload(raw: string | Record<string, unknown>): {
  valid: boolean;
  serialized?: string;
  error?: string;
} {
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { valid: false, error: 'Configuration must be a valid JSON object.' };
    }
    const serialized = JSON.stringify(parsed);
    if (serialized.length > 2_000_000) {
      return { valid: false, error: 'Configuration exceeds maximum allowed size.' };
    }
    return { valid: true, serialized };
  } catch {
    return { valid: false, error: 'Invalid JSON configuration.' };
  }
}
