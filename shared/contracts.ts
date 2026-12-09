import { defineRpc } from "@getpaseo/plugin";
import { z } from "zod";

export const entrySchema = z.object({
  name: z.string(),
  path: z.string(),
  kind: z.enum(["directory", "file"]),
  size: z.number(),
  /** Milliseconds since the epoch. */
  modifiedAt: z.number(),
});

export type FolderEntry = z.infer<typeof entrySchema>;

/** Lists one directory on the daemon host. `~` and `~/...` expand to the daemon user's home. */
export const listDirectoryRpc = defineRpc({
  name: "folders.list",
  input: z.object({ path: z.string().min(1), showHidden: z.boolean() }),
  output: z.object({
    path: z.string(),
    parent: z.string().nullable(),
    /** The daemon user's home, so the client can show `~` paths. */
    home: z.string(),
    /** The daemon's `process.platform`, to name its file manager. */
    platform: z.string(),
    /** Unsorted; the panel sorts by the chosen column. */
    entries: z.array(entrySchema),
  }),
});

/** Opens a path with an app on the daemon host. Only used when the daemon runs on this computer. */
export const openLocalRpc = defineRpc({
  name: "folders.open-local",
  input: z.object({ editorId: z.string().min(1), path: z.string().min(1) }),
  output: z.object({ opened: z.boolean() }),
});

/**
 * Finds files and folders under `root` whose names contain the query's characters in order.
 * `directory` is the match's folder relative to `root`, empty at the root.
 */
export const searchRpc = defineRpc({
  name: "folders.search",
  input: z.object({
    root: z.string().min(1),
    query: z.string().min(1),
    showHidden: z.boolean(),
  }),
  output: z.object({
    matches: z.array(entrySchema.extend({ directory: z.string() })),
    /** True when the walk stopped at its entry or time budget. */
    truncated: z.boolean(),
  }),
});
