import { Monitor, Moon, Sun } from 'lucide-react';
import { type ThemePreference, useUiStore } from '@/stores/uiStore';

const NEXT: Record<ThemePreference, ThemePreference> = { system: 'light', light: 'dark', dark: 'system' };
const ICON = { system: Monitor, light: Sun, dark: Moon } as const;
const LABEL: Record<ThemePreference, string> = {
  system: 'Theme follows your device',
  light: 'Light theme',
  dark: 'Dark theme',
};

export function ThemeToggle({ showLabel = false }: { showLabel?: boolean }) {
  const theme = useUiStore((s) => s.theme);
  const setTheme = useUiStore((s) => s.setTheme);
  const Icon = ICON[theme];
  return (
    <button
      type="button"
      onClick={() => setTheme(NEXT[theme])}
      className="flex h-10 items-center gap-2 rounded-xl px-2.5 text-sm text-ink-2 hover:bg-surface-2 hover:text-ink"
      title={`${LABEL[theme]}. Click to change`}
    >
      <Icon className="size-[1.125rem]" />
      {showLabel ? <span>{LABEL[theme]}</span> : <span className="sr-only">{LABEL[theme]}. Change theme</span>}
    </button>
  );
}
