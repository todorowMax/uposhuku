import { eq } from "drizzle-orm";
import { managedPerformers } from "@/db/schema";
import { getDb } from "./db";

export const getManagedTier = async (userId: string) => {
  const [row] = await getDb().select({ tier: managedPerformers.tier }).from(managedPerformers).where(eq(managedPerformers.userId, userId));
  return row?.tier ?? null;
};

export const managedTiers = async () => {
  const rows = await getDb().select({ userId: managedPerformers.userId, tier: managedPerformers.tier }).from(managedPerformers);
  return new Map(rows.map(({ userId, tier }) => [userId, tier]));
};
