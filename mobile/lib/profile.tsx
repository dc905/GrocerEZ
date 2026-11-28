import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';

import { api } from './api';
import { useSession } from './session';
import type { Profile } from './types';

interface ProfileContextValue {
  profile: Profile | null;
  reload: () => Promise<void>;
  update: (patch: Parameters<typeof api.updateProfile>[0]) => Promise<void>;
}

const ProfileContext = createContext<ProfileContextValue | null>(null);

/** The signed-in user's profile (allergies, diets…), shared by every screen. */
export function ProfileProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const { user } = useSession();
  const userId = user?.id;

  const reload = useCallback(async () => {
    if (!userId) return setProfile(null);
    try {
      setProfile(await api.profile());
    } catch {
      // screens show their own error states
    }
  }, [userId]);

  const update = useCallback(async (patch: Parameters<typeof api.updateProfile>[0]) => {
    setProfile(await api.updateProfile(patch));
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  return <ProfileContext.Provider value={{ profile, reload, update }}>{children}</ProfileContext.Provider>;
}

export function useProfile(): ProfileContextValue {
  const ctx = useContext(ProfileContext);
  if (!ctx) throw new Error('useProfile must be used inside <ProfileProvider>');
  return ctx;
}
