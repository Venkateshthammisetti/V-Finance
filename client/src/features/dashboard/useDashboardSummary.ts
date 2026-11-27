import { type DashboardSummary, buildDashboardSummary, buildDemoSnapshot } from '@vfin/shared';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/stores/authStore';

/**
 * Signed in: the server computes the summary (null until the opening figures are imported).
 * Demo mode (no Firebase config): the same shared builder runs on the seed profile.
 * Either way the component only renders numbers — it never calculates them.
 */
export function useDashboardSummary() {
  const status = useAuthStore((s) => s.status);
  const uid = useAuthStore((s) => s.user?.uid ?? null);

  return useQuery({
    queryKey: ['dashboard', 'summary', status === 'demo' ? 'demo' : uid],
    enabled: status === 'demo' || status === 'signed-in',
    queryFn: async (): Promise<DashboardSummary | null> => {
      if (status === 'demo') return buildDashboardSummary(buildDemoSnapshot(new Date()));
      const { summary } = await apiFetch<{ summary: DashboardSummary | null }>('/dashboard/summary');
      return summary;
    },
    staleTime: 60_000,
  });
}
