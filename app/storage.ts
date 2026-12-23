import { supabase } from "../supabase";

export async function ownPhotoPath(fileName: string) {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw error ?? new Error("Сначала войдите в аккаунт.");
  return `${data.user.id}/${fileName}`;
}

export function storagePathFromPublicUrl(url?: string | null) {
  if (!url) return null;
  const marker = "/photos/";
  const index = url.indexOf(marker);
  if (index < 0) return null;
  const path = url.slice(index + marker.length).split("?")[0];
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}
