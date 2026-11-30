import { prisma } from '@discord-rpc/database';
import { grantBadgeIfMissing } from './badgeInventory';

export interface RecordDonationInput {
  userId: string;
  externalTransactionId?: string | null;
  amountCents?: number;
  currency?: string;
  source?: string;
  status?: string;
}

export interface RecordDonationResult {
  recorded: boolean;
  ignored: boolean;
  duplicate: boolean;
  completedCount: number;
  unlockedBadges: string[];
}

/**
 * Records a donation transaction idempotently and unlocks donation progression badges:
 * - 1st completed qualifying donation -> `donor` (Donator)
 * - 50th completed qualifying donation -> `legendary_donator` (Legendary Donator)
 * Non-completed statuses (PENDING, FAILED, CANCELLED) are ignored and never unlock badges.
 */
export async function recordCompletedDonation(
  input: RecordDonationInput
): Promise<RecordDonationResult> {
  const normalizedStatus = (input.status || 'COMPLETED').trim().toUpperCase();
  if (normalizedStatus !== 'COMPLETED') {
    return {
      recorded: false,
      ignored: true,
      duplicate: false,
      completedCount: 0,
      unlockedBadges: [],
    };
  }

  const extId = input.externalTransactionId?.trim() || null;

  const txResult = await prisma.$transaction(async (tx) => {
    if (extId) {
      const existing = await tx.donation.findUnique({
        where: { externalTransactionId: extId },
      });
      if (existing) {
        const count = await tx.donation.count({
          where: { userId: input.userId, status: 'COMPLETED' },
        });
        return { duplicate: true, count };
      }
    }

    await tx.donation.create({
      data: {
        userId: input.userId,
        externalTransactionId: extId,
        amountCents: Math.max(0, Math.round(input.amountCents ?? 0)),
        currency: (input.currency || 'USD').trim().toUpperCase().slice(0, 8),
        status: 'COMPLETED',
        source: (input.source || 'PADDLE').trim().toUpperCase().slice(0, 32),
      },
    });

    const count = await tx.donation.count({
      where: { userId: input.userId, status: 'COMPLETED' },
    });

    return { duplicate: false, count };
  });

  const unlockedBadges: string[] = [];
  if (txResult.count >= 1) {
    if (await grantBadgeIfMissing(input.userId, 'donor')) {
      unlockedBadges.push('donor');
    }
  }
  if (txResult.count >= 50) {
    if (await grantBadgeIfMissing(input.userId, 'legendary_donator')) {
      unlockedBadges.push('legendary_donator');
    }
  }

  return {
    recorded: !txResult.duplicate,
    ignored: false,
    duplicate: txResult.duplicate,
    completedCount: txResult.count,
    unlockedBadges,
  };
}
