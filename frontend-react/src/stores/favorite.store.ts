import { create } from "zustand";

const STORAGE_KEY = "davs:favorites";

function loadInitialFavorites(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function saveFavorites(ids: string[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage quota errors
  }
}

interface FavoriteState {
  favoriteIds: string[];
  isFavorite: (ids: Array<string | undefined | null>) => boolean;
  toggleFavorite: (ids: Array<string | undefined | null>) => boolean;
}

export const useFavoriteStore = create<FavoriteState>((set, get) => ({
  favoriteIds: loadInitialFavorites(),

  isFavorite: (ids) => {
    const current = get().favoriteIds;
    return ids.some((id) => Boolean(id) && current.includes(id as string));
  },

  toggleFavorite: (ids) => {
    const validIds = Array.from(new Set(ids.filter((id): id is string => Boolean(id))));
    if (validIds.length === 0) return false;
    const current = get().favoriteIds;
    const alreadyFav = validIds.some((id) => current.includes(id));
    const next = alreadyFav
      ? current.filter((id) => !validIds.includes(id))
      : Array.from(new Set([...current, ...validIds]));
    saveFavorites(next);
    set({ favoriteIds: next });
    return !alreadyFav;
  },
}));
