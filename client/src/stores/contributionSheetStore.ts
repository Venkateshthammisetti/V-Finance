import { create } from 'zustand';

interface ContributionSheetState {
  open: boolean;
  goalId: string | null;
  openFor: (goalId?: string | null) => void;
  close: () => void;
}

/** Goal contribution sheet, opened from the FAB or a goal card. */
export const useContributionSheet = create<ContributionSheetState>((set) => ({
  open: false,
  goalId: null,
  openFor: (goalId = null) => set({ open: true, goalId }),
  close: () => set({ open: false }),
}));
