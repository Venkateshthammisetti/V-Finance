import { type DashboardSummary, buildDashboardSummary, buildDemoSnapshot } from '@vfin/shared';

export interface DashboardService {
  getSummary(userId: string, now: Date): Promise<DashboardSummary>;
}

/**
 * PHASE 1: returns the seed-profile summary (flagged isSample) for every user.
 * PHASE 2 replaces the snapshot with one assembled from the user's accounts,
 * transactions and investments; buildDashboardSummary stays the same.
 */
export const seedDashboardService: DashboardService = {
  async getSummary(_userId, now) {
    return buildDashboardSummary(buildDemoSnapshot(now));
  },
};
