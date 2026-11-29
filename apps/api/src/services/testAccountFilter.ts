const E2E_USERNAME_PREFIXES = [
  'abv_free_',
  'abv_prem_',
  'abv_admin_',
  'upload_audit_',
  'sync_e2e_',
  'e2e_test_',
  'test_e2e_',
];

/**
 * Determines whether a user/profile record is an internal E2E test account.
 * Never filters genuine ADMIN, PREMIUM, or FREE users.
 */
export function isTestAccountProfile(record: {
  designConfig?: string | null;
  user?: {
    username?: string | null;
    email?: string | null;
    discordId?: string | null;
  } | null;
}): boolean {
  if (record.designConfig && typeof record.designConfig === 'string') {
    try {
      const parsed = JSON.parse(record.designConfig);
      if (parsed && (parsed.__isTestAccount === true || typeof parsed.testRunId === 'string')) {
        return true;
      }
    } catch {
      // ignore malformed JSON
    }
  }

  const user = record.user;
  if (!user) return false;

  const hasVerifiedEmail = Boolean(user.email && user.email.trim().length > 0);
  if (hasVerifiedEmail) {
    return false;
  }

  const username = (user.username || '').trim().toLowerCase();
  if (E2E_USERNAME_PREFIXES.some((prefix) => username.startsWith(prefix))) {
    return true;
  }

  const discordId = (user.discordId || '').trim();
  if (/^(666[123]\d{10,}|9991\d{10,})$/.test(discordId)) {
    return true;
  }

  return false;
}

/**
 * Prisma where-clause fragment to exclude E2E test accounts at the database query level
 * while preserving all genuine ADMIN, PREMIUM, and FREE user profiles.
 */
export function buildGenuineLeaderboardWhere() {
  return {
    visibility: 'PUBLIC',
    AND: [
      {
        OR: [
          { designConfig: null },
          {
            NOT: {
              designConfig: { contains: '"__isTestAccount":true' },
            },
          },
        ],
      },
      {
        user: {
          username: { not: '' },
          OR: [
            { email: { not: null } },
            {
              AND: E2E_USERNAME_PREFIXES.map((prefix) => ({
                NOT: { username: { startsWith: prefix } },
              })),
            },
          ],
        },
      },
    ],
  };
}
