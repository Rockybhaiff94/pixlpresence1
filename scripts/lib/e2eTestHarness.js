const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

function loadRootEnvIfMissing() {
  if (process.env.TEST_DATABASE_URL || process.env.DATABASE_URL) return;
  const envPath = path.resolve(__dirname, "../../.env");
  if (!fs.existsSync(envPath)) return;
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    const key = m[1];
    let val = m[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    if (!process.env[key]) process.env[key] = val;
  }
}

/**
 * Validates that E2E scripts do not accidentally mutate a production database
 * unless explicitly authorized via TEST_DATABASE_URL or ALLOW_SHARED_E2E_DB=1.
 */
function assertSafeTestDatabase() {
  loadRootEnvIfMissing();
  if (process.env.TEST_DATABASE_URL && process.env.TEST_DATABASE_URL.trim()) {
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL.trim();
    return { mode: "isolated_test_db", url: process.env.DATABASE_URL };
  }

  const dbUrl = (process.env.DATABASE_URL || "").trim();
  if (!dbUrl) {
    throw new Error("[E2E Guard] Neither TEST_DATABASE_URL nor DATABASE_URL is configured. Aborting safely.");
  }

  const isLocalDb =
    /^postgres(ql)?:\/\/[^@]+@(localhost|127\.0\.0\.1|\[::1\])[:/]/i.test(dbUrl) ||
    /^file:/i.test(dbUrl) ||
    /[/_-]test([/?]|$)/i.test(dbUrl);

  if (!isLocalDb && process.env.ALLOW_SHARED_E2E_DB !== "1") {
    throw new Error(
      "[E2E Guard] Refusing to run E2E test against a non-local/production database without TEST_DATABASE_URL or ALLOW_SHARED_E2E_DB=1."
    );
  }

  return { mode: isLocalDb ? "local_db" : "shared_authorized_db", url: dbUrl };
}

function buildTestProfileDesignConfig(testRunId, extra = {}) {
  return JSON.stringify({
    __isTestAccount: true,
    testRunId,
    ...extra,
  });
}

function createE2eRunTracker(prisma) {
  const testRunId = `e2e_${Date.now().toString(36)}_${crypto.randomBytes(4).toString("hex")}`;
  const trackedUserIds = new Set();
  let cleaned = false;

  const trackUser = (userId) => {
    if (userId && typeof userId === "string") {
      trackedUserIds.add(userId);
    }
  };

  const cleanup = async () => {
    if (cleaned) return { deletedUsers: 0 };
    cleaned = true;
    const ids = Array.from(trackedUserIds);
    if (ids.length === 0) return { deletedUsers: 0 };

    const result = await prisma.$transaction(async (tx) => {
      // Delete non-cascading AuditLog references first so User deletion never fails on FK constraints
      await tx.auditLog.deleteMany({ where: { adminId: { in: ids } } });
      return tx.user.deleteMany({ where: { id: { in: ids } } });
    });

    console.log(`[E2E Cleanup] Removed ${result.count} test user(s) for run ${testRunId}`);
    return { deletedUsers: result.count };
  };

  const handleSignal = async (signal) => {
    console.warn(`[E2E Cleanup] Caught ${signal}; cleaning up run ${testRunId}...`);
    try {
      await cleanup();
    } catch (err) {
      console.error("[E2E Cleanup] Signal cleanup error:", err);
    } finally {
      await prisma.$disconnect().catch(() => {});
      process.exit(1);
    }
  };

  process.once("SIGINT", () => handleSignal("SIGINT"));
  process.once("SIGTERM", () => handleSignal("SIGTERM"));

  return { testRunId, trackUser, cleanup };
}

module.exports = {
  assertSafeTestDatabase,
  buildTestProfileDesignConfig,
  createE2eRunTracker,
};
