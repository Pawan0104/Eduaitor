/**
 * One-time migration for Additional Fee demands.
 *
 * The old unique index on feepro assignments does not include additionalFeeId,
 * so a student could not hold two additional fees. This drops that index and
 * builds the replacement defined in feeProModels.js. Safe to re-run.
 *
 * Usage: node scripts/migrateFeeProAdditionalIndex.mjs
 */
import "dotenv/config";
import mongoose from "mongoose";
import { FeeProAssignment } from "../models/feeProModels.js";

await mongoose.connect(process.env.MONGO_URI);
const collection = mongoose.connection.collection(FeeProAssignment.collection.name);
const indexes = await collection.indexes();
for (const index of indexes) {
  const keys = Object.keys(index.key || {});
  if (index.unique && keys.includes("structureId") && !keys.includes("additionalFeeId")) {
    await collection.dropIndex(index.name);
    console.log(`dropped old index: ${index.name}`);
  }
}
await FeeProAssignment.createIndexes();
const after = (await collection.indexes()).map((index) => index.name);
console.log("indexes now:", after.join(", "));
await mongoose.disconnect();
