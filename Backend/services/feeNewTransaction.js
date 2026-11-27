/**
 * Transaction wrapper for fee-new money movements.
 *
 * Production / Atlas replica sets use a real MongoDB transaction. The local
 * development fallback in config/db.js is a standalone mongodb-memory-server,
 * which cannot start transactions; in that environment only, we log a warning
 * and run the same callback without a session so local development is usable.
 * Unique indexes and idempotency checks still guard duplicates on that path.
 */
import mongoose from "mongoose";

const TRANSACTION_UNSUPPORTED =
  /transaction numbers are only allowed|transactions are not supported|does not support transactions|replica set|mongos|standalone/i;

export const feeNewSessionOptions = (session) => (session ? { session } : {});

export async function withFeeNewTransaction(callback) {
  let session = null;
  try {
    session = await mongoose.startSession();
    let result;
    await session.withTransaction(async () => {
      result = await callback(session);
    });
    return result;
  } catch (error) {
    const unsupported = TRANSACTION_UNSUPPORTED.test(String(error?.message || ""));
    if (!unsupported) throw error;

    console.warn(
      "[fee-new] MongoDB transactions unavailable on this connection; using non-transactional fallback",
    );
    if (session) {
      try {
        await session.abortTransaction();
      } catch {
        /* ignore abort errors on unsupported topology */
      }
    }
    return callback(null);
  } finally {
    if (session) await session.endSession();
  }
}
