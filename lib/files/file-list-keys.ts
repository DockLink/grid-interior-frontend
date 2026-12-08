/**
 * Query-key prefixes of every cached list that can show a project's files.
 * Invalidated after an upload / replace / delete (see invalidateProjectFileLists).
 * Kept literal (no imports) so it can be unit tested; a test checks these
 * prefixes cover the real keys built by lib/query/keys.ts.
 */
export function projectFileListPrefixes(projectId: string): ReadonlyArray<readonly unknown[]> {
  return [
    // Project gallery board: ["project-gallery-files", projectId, folderPaths]
    ["project-gallery-files", projectId],
    // Per-project recent files: queryKeys.files.recent(projectId, limit)
    ["files", "recent", projectId],
    // Dashboard / Files page recent files across projects: queryKeys.files.recentGlobal(...)
    ["files", "recentGlobal"],
  ];
}
