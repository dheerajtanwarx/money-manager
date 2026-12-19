import { create } from 'zustand';

export interface Account { id: string; email: string; emailVerified: boolean; createdAt: string }

interface AccountState {
  /** undefined = not loaded yet; null = signed out. */
  account: Account | null | undefined;
  setAccount: (a: Account | null) => void;
}

export const useAccount = create<AccountState>((set) => ({
  account: undefined,
  setAccount: (account) => set({ account }),
}));
