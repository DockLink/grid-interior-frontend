"use client";

import { useQuery } from "@tanstack/react-query";

import { isAuthDisabled } from "@/lib/auth/dev-bypass";
import { downloadUrlQueryOptions } from "@/lib/files/file-cache";

/**
 * Presigned avatar URL. Shared cache per file id (valid until shortly before
 * expiry), so a list of 50 avatars for the same few users — or remounting a
 * list — does not re-request a URL for every avatar instance.
 */
export function useAvatarUrl(fileId: string | null | undefined): string | null {
  const enabled = Boolean(fileId) && !isAuthDisabled();
  const { data } = useQuery({
    ...downloadUrlQueryOptions(fileId ?? ""),
    enabled,
    retry: false,
  });
  return enabled ? (data?.downloadUrl ?? null) : null;
}
