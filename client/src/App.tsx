import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { RouterProvider } from 'react-router';
import { UpdatePrompt } from '@/components/layout/Connectivity';
import { router } from '@/router';
import { useAuthStore } from '@/stores/authStore';
import { applyTheme, useUiStore } from '@/stores/uiStore';

export function App() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: 1, refetchOnWindowFocus: true },
          // Financial writes are never retried automatically, to avoid duplicates.
          mutations: { retry: 0 },
        },
      }),
  );
  const theme = useUiStore((s) => s.theme);
  const initAuth = useAuthStore((s) => s.init);

  useEffect(() => initAuth(), [initAuth]);

  useEffect(() => {
    applyTheme(theme);
    if (theme !== 'system') return;
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    const onChange = () => applyTheme('system');
    media?.addEventListener('change', onChange);
    return () => media?.removeEventListener('change', onChange);
  }, [theme]);

  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <UpdatePrompt />
    </QueryClientProvider>
  );
}
