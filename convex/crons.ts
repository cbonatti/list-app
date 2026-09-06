import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";
const crons = cronJobs();
crons.interval(
  "remove orphan audio uploads",
  { hours: 6 },
  internal.storageCleanup.sweep,
  {},
);
export default crons;
