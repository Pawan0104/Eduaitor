/** TEMP QA seed: enable the fees module for the QA parent school. */
import dotenv from "dotenv";
import mongoose from "mongoose";
import School from "../models/school.js";

dotenv.config({ path: "./.env" });
await mongoose.connect(process.env.MONGO_URI, { tlsAllowInvalidHostnames: true });
const result = await School.updateMany(
  { slug: { $in: ["qa-unified-parent-a", "qa-unified-parent-b"] } },
  { $addToSet: { subscribed_modules: { $each: ["fees", "gatepass"] } } },
);
console.log({ matched: result.matchedCount, modified: result.modifiedCount });
await mongoose.disconnect();
