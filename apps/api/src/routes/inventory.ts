import { Router } from 'express';
import { prisma } from '@discord-rpc/database';
import { requireAuth } from './rpc';
import { io } from '../index';
import {
  acquireInventoryItem,
  recordInventoryHistory,
  validateProfileDesignConfigPayload,
} from '../services/inventoryService';

export const inventoryRouter = Router();

/**
 * GET /api/inventory/items
 * Paginated list of owned & acquired assets/templates (PURCHASED or FREE).
 */
inventoryRouter.get('/items', requireAuth, async (req: any, res) => {
  try {
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit || '24'), 10) || 24));
    const acquisitionType =
      typeof req.query.acquisitionType === 'string' &&
      (req.query.acquisitionType === 'PURCHASED' || req.query.acquisitionType === 'FREE')
        ? req.query.acquisitionType
        : undefined;
    const assetType =
      typeof req.query.assetType === 'string' && req.query.assetType.trim() && req.query.assetType !== 'ALL'
        ? req.query.assetType.trim()
        : undefined;

    const where: any = {
      userId: req.user.id,
      ...(acquisitionType ? { acquisitionType } : {}),
      ...(assetType ? { assetType } : {}),
    };

    const [items, totalCount] = await Promise.all([
      prisma.inventoryItem.findMany({
        where,
        orderBy: { acquiredAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.inventoryItem.count({ where }),
    ]);

    res.set('Cache-Control', 'no-store');
    res.json({
      items,
      totalCount,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(totalCount / limit)),
    });
  } catch (err: any) {
    console.error('[Inventory Items Error]:', err);
    res.status(500).json({ error: 'Failed to retrieve inventory items' });
  }
});

/**
 * POST /api/inventory/acquire
 * Idempotently records a FREE asset/template acquisition in the user's Inventory.
 * Purchased acquisitions can only be created by trusted payment fulfillment.
 */
inventoryRouter.post('/acquire', requireAuth, async (req: any, res) => {
  try {
    const { sourceKey, name, assetType, previewUrl, assetUrl, creatorName, templateId, metadata } =
      req.body || {};
    if (!sourceKey || typeof sourceKey !== 'string' || !name || typeof name !== 'string') {
      return res.status(400).json({ error: 'sourceKey and name are required.' });
    }

    // If acquiring a template by templateId, verify it exists and is free/global
    if (templateId) {
      const tpl = await prisma.activityTemplate.findUnique({ where: { id: String(templateId) } });
      if (!tpl || (!tpl.isGlobal && tpl.userId !== req.user.id)) {
        return res.status(404).json({ error: 'Template not found.' });
      }
      try {
        const cfg = JSON.parse(tpl.config || '{}');
        if (cfg?.isPremiumRequired && !req.user.premiumStatus && req.user.role !== 'ADMIN') {
          return res.status(403).json({ error: 'This template requires Premium or a purchase.' });
        }
      } catch {}
    }

    const item = await acquireInventoryItem({
      userId: req.user.id,
      sourceKey,
      name,
      assetType: typeof assetType === 'string' ? assetType : 'asset',
      previewUrl: typeof previewUrl === 'string' ? previewUrl : null,
      assetUrl: typeof assetUrl === 'string' ? assetUrl : null,
      creatorName: typeof creatorName === 'string' ? creatorName : 'Pixel.gg',
      acquisitionType: 'FREE',
      templateId: typeof templateId === 'string' ? templateId : null,
      metadata: metadata && typeof metadata === 'object' ? metadata : {},
    });

    res.json({ success: true, item });
  } catch (err: any) {
    console.error('[Inventory Acquire Error]:', err);
    res.status(500).json({ error: 'Failed to acquire inventory item' });
  }
});

/**
 * GET /api/inventory/presets
 * Paginated list of Saved Presets owned by the authenticated user.
 */
inventoryRouter.get('/presets', requireAuth, async (req: any, res) => {
  try {
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit || '24'), 10) || 24));

    const [presets, totalCount] = await Promise.all([
      prisma.profilePreset.findMany({
        where: { userId: req.user.id },
        orderBy: { updatedAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.profilePreset.count({ where: { userId: req.user.id } }),
    ]);

    res.set('Cache-Control', 'no-store');
    res.json({
      presets,
      totalCount,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(totalCount / limit)),
    });
  } catch (err: any) {
    console.error('[Inventory Presets List Error]:', err);
    res.status(500).json({ error: 'Failed to load saved presets' });
  }
});

/**
 * POST /api/inventory/presets
 * Saves the user's current profile configuration (or submitted valid designConfig) as a reusable Preset.
 */
inventoryRouter.post('/presets', requireAuth, async (req: any, res) => {
  try {
    const { name, description, designConfig: rawConfig } = req.body || {};
    const cleanName = typeof name === 'string' && name.trim() ? name.trim().slice(0, 80) : 'Untitled Preset';

    const profile = await prisma.profile.findUnique({ where: { userId: req.user.id } });
    if (!profile) {
      return res.status(404).json({ error: 'Profile not found' });
    }

    const configToValidate = rawConfig !== undefined ? rawConfig : profile.designConfig || '{}';
    const check = validateProfileDesignConfigPayload(configToValidate);
    if (!check.valid || !check.serialized) {
      return res.status(400).json({ error: check.error || 'Invalid profile configuration' });
    }

    const preset = await prisma.profilePreset.create({
      data: {
        userId: req.user.id,
        name: cleanName,
        description: typeof description === 'string' ? description.trim().slice(0, 200) : null,
        designConfig: check.serialized,
        bio: profile.bio || null,
        theme: profile.themeId || null,
      },
    });

    await recordInventoryHistory({
      userId: req.user.id,
      actionType: 'PRESET_CREATED',
      presetId: preset.id,
      presetName: preset.name,
      summary: `Created preset "${preset.name}"`,
      snapshotJson: preset.designConfig,
    });

    res.json({ success: true, preset });
  } catch (err: any) {
    console.error('[Inventory Preset Create Error]:', err);
    res.status(500).json({ error: 'Failed to save preset' });
  }
});

/**
 * PATCH /api/inventory/presets/:id
 * Updates a preset's name, description, or refreshes it with current profile configuration.
 */
inventoryRouter.patch('/presets/:id', requireAuth, async (req: any, res) => {
  try {
    const existing = await prisma.profilePreset.findUnique({ where: { id: req.params.id } });
    if (!existing || existing.userId !== req.user.id) {
      return res.status(404).json({ error: 'Preset not found' });
    }

    const { name, description, refreshFromCurrentProfile, designConfig: rawConfig } = req.body || {};
    let nextConfig = existing.designConfig;
    let nextBio = existing.bio;
    let nextTheme = existing.theme;

    if (refreshFromCurrentProfile) {
      const profile = await prisma.profile.findUnique({ where: { userId: req.user.id } });
      if (profile?.designConfig) {
        nextConfig = profile.designConfig;
        nextBio = profile.bio;
        nextTheme = profile.themeId;
      }
    } else if (rawConfig !== undefined) {
      const check = validateProfileDesignConfigPayload(rawConfig);
      if (!check.valid || !check.serialized) {
        return res.status(400).json({ error: check.error || 'Invalid profile configuration' });
      }
      nextConfig = check.serialized;
    }

    const updated = await prisma.profilePreset.update({
      where: { id: existing.id },
      data: {
        ...(typeof name === 'string' && name.trim() ? { name: name.trim().slice(0, 80) } : {}),
        ...(description !== undefined
          ? { description: typeof description === 'string' ? description.trim().slice(0, 200) : null }
          : {}),
        designConfig: nextConfig,
        bio: nextBio,
        theme: nextTheme,
      },
    });

    await recordInventoryHistory({
      userId: req.user.id,
      actionType: 'PRESET_UPDATED',
      presetId: updated.id,
      presetName: updated.name,
      summary: `Updated preset "${updated.name}"`,
      snapshotJson: updated.designConfig,
    });

    res.json({ success: true, preset: updated });
  } catch (err: any) {
    console.error('[Inventory Preset Update Error]:', err);
    res.status(500).json({ error: 'Failed to update preset' });
  }
});

/**
 * POST /api/inventory/presets/:id/duplicate
 */
inventoryRouter.post('/presets/:id/duplicate', requireAuth, async (req: any, res) => {
  try {
    const existing = await prisma.profilePreset.findUnique({ where: { id: req.params.id } });
    if (!existing || existing.userId !== req.user.id) {
      return res.status(404).json({ error: 'Preset not found' });
    }

    const copy = await prisma.profilePreset.create({
      data: {
        userId: req.user.id,
        name: `${existing.name} (Copy)`.slice(0, 80),
        description: existing.description,
        previewUrl: existing.previewUrl,
        designConfig: existing.designConfig,
        bio: existing.bio,
        theme: existing.theme,
      },
    });

    await recordInventoryHistory({
      userId: req.user.id,
      actionType: 'PRESET_DUPLICATED',
      presetId: copy.id,
      presetName: copy.name,
      summary: `Duplicated "${existing.name}" as "${copy.name}"`,
      snapshotJson: copy.designConfig,
    });

    res.json({ success: true, preset: copy });
  } catch (err: any) {
    console.error('[Inventory Preset Duplicate Error]:', err);
    res.status(500).json({ error: 'Failed to duplicate preset' });
  }
});

/**
 * POST /api/inventory/presets/:id/apply
 * Applies a saved preset to the user's active profile without altering account identity.
 */
inventoryRouter.post('/presets/:id/apply', requireAuth, async (req: any, res) => {
  try {
    const preset = await prisma.profilePreset.findUnique({ where: { id: req.params.id } });
    if (!preset || preset.userId !== req.user.id) {
      return res.status(404).json({ error: 'Preset not found' });
    }

    const check = validateProfileDesignConfigPayload(preset.designConfig);
    if (!check.valid || !check.serialized) {
      return res.status(400).json({ error: check.error || 'Preset configuration is invalid.' });
    }

    const updatedProfile = await prisma.profile.update({
      where: { userId: req.user.id },
      data: {
        designConfig: check.serialized,
        ...(preset.theme ? { themeId: preset.theme } : {}),
        profileVersion: { increment: 1 },
      },
    });

    await recordInventoryHistory({
      userId: req.user.id,
      actionType: 'PRESET_APPLIED',
      presetId: preset.id,
      presetName: preset.name,
      summary: `Applied preset "${preset.name}"`,
      snapshotJson: check.serialized,
    });

    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { username: true },
    });
    if (user?.username) {
      io.to(`profile:${user.username.toLowerCase()}`).emit('profile_updated', {
        username: user.username,
      });
    }

    res.json({ success: true, profileVersion: updatedProfile.profileVersion });
  } catch (err: any) {
    console.error('[Inventory Preset Apply Error]:', err);
    res.status(500).json({ error: 'Failed to apply preset' });
  }
});

/**
 * DELETE /api/inventory/presets/:id
 * Deletes a saved preset without erasing its historical activity records.
 */
inventoryRouter.delete('/presets/:id', requireAuth, async (req: any, res) => {
  try {
    const existing = await prisma.profilePreset.findUnique({ where: { id: req.params.id } });
    if (!existing || existing.userId !== req.user.id) {
      return res.status(404).json({ error: 'Preset not found' });
    }

    await prisma.profilePreset.delete({ where: { id: existing.id } });

    await recordInventoryHistory({
      userId: req.user.id,
      actionType: 'PRESET_DELETED',
      presetId: existing.id,
      presetName: existing.name,
      summary: `Deleted preset "${existing.name}"`,
      snapshotJson: existing.designConfig,
    });

    res.json({ success: true });
  } catch (err: any) {
    console.error('[Inventory Preset Delete Error]:', err);
    res.status(500).json({ error: 'Failed to delete preset' });
  }
});

/**
 * GET /api/inventory/history
 * Paginated, read-only history of preset and profile configuration activity.
 */
inventoryRouter.get('/history', requireAuth, async (req: any, res) => {
  try {
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit || '20'), 10) || 20));

    const [events, totalEvents, snapshots] = await Promise.all([
      prisma.inventoryHistoryEvent.findMany({
        where: { userId: req.user.id },
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        select: {
          id: true,
          actionType: true,
          presetId: true,
          presetName: true,
          summary: true,
          createdAt: true,
          snapshotJson: true,
        },
      }),
      prisma.inventoryHistoryEvent.count({ where: { userId: req.user.id } }),
      page === 1
        ? prisma.profileHistorySnapshot.findMany({
            where: { userId: req.user.id, expiresAt: { gt: new Date() } },
            orderBy: { createdAt: 'desc' },
            take: 10,
            select: {
              id: true,
              profileVersion: true,
              saveSource: true,
              createdAt: true,
            },
          })
        : Promise.resolve([]),
    ]);

    const normalizedEvents = events.map((ev) => ({
      id: ev.id,
      source: 'event' as const,
      actionType: ev.actionType,
      presetId: ev.presetId,
      presetName: ev.presetName,
      summary: ev.summary || ev.actionType,
      canRestore: Boolean(ev.snapshotJson),
      createdAt: ev.createdAt,
    }));

    const normalizedSnapshots = snapshots.map((snap) => ({
      id: `snap:${snap.id}`,
      source: 'snapshot' as const,
      actionType: 'PROFILE_SAVED',
      presetId: null,
      presetName: `Version v${snap.profileVersion}`,
      summary: `Profile snapshot (${snap.saveSource})`,
      canRestore: true,
      createdAt: snap.createdAt,
    }));

    const merged = [...normalizedEvents, ...normalizedSnapshots].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    res.set('Cache-Control', 'no-store');
    res.json({
      history: merged,
      totalCount: totalEvents,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(totalEvents / limit)),
    });
  } catch (err: any) {
    console.error('[Inventory History Error]:', err);
    res.status(500).json({ error: 'Failed to retrieve history' });
  }
});

/**
 * POST /api/inventory/history/:id/restore
 * Restores a previous configuration from an InventoryHistoryEvent or ProfileHistorySnapshot.
 */
inventoryRouter.post('/history/:id/restore', requireAuth, async (req: any, res) => {
  try {
    const rawId = String(req.params.id || '');
    let snapshotJson: string | null = null;
    let label = 'Previous Configuration';

    if (rawId.startsWith('snap:')) {
      const snapId = rawId.slice(5);
      const snap = await prisma.profileHistorySnapshot.findFirst({
        where: { id: snapId, userId: req.user.id },
      });
      if (!snap) {
        return res.status(404).json({ error: 'History snapshot not found or expired' });
      }
      const parsedSnap = JSON.parse(snap.snapshotJson);
      snapshotJson =
        typeof parsedSnap?.designConfig === 'string'
          ? parsedSnap.designConfig
          : JSON.stringify(parsedSnap?.designConfig || parsedSnap);
      label = `Profile v${snap.profileVersion}`;
    } else {
      const ev = await prisma.inventoryHistoryEvent.findUnique({
        where: { id: rawId },
      });
      if (!ev || ev.userId !== req.user.id || !ev.snapshotJson) {
        return res.status(404).json({ error: 'Restorable history entry not found' });
      }
      snapshotJson = ev.snapshotJson;
      label = ev.presetName || ev.actionType;
    }

    const check = validateProfileDesignConfigPayload(snapshotJson || '{}');
    if (!check.valid || !check.serialized) {
      return res.status(400).json({ error: check.error || 'Historical configuration is invalid' });
    }

    const updatedProfile = await prisma.profile.update({
      where: { userId: req.user.id },
      data: {
        designConfig: check.serialized,
        profileVersion: { increment: 1 },
      },
    });

    await recordInventoryHistory({
      userId: req.user.id,
      actionType: 'PROFILE_RESTORED',
      presetName: label,
      summary: `Restored configuration from "${label}"`,
      snapshotJson: check.serialized,
    });

    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { username: true },
    });
    if (user?.username) {
      io.to(`profile:${user.username.toLowerCase()}`).emit('profile_updated', {
        username: user.username,
      });
    }

    res.json({ success: true, profileVersion: updatedProfile.profileVersion });
  } catch (err: any) {
    console.error('[Inventory History Restore Error]:', err);
    res.status(500).json({ error: 'Failed to restore historical configuration' });
  }
});
