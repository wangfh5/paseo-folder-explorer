import { spawn } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { lstat, readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { delimiter, dirname, join, relative, resolve } from "node:path";
import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import type {
  FolderEntry,
  listDirectoryRpc,
  openLocalRpc,
  searchRpc,
} from "../shared/contracts";

function expandHome(path: string): string {
  if (path === "~") return homedir();
  if (path.startsWith("~/")) return join(homedir(), path.slice(2));
  return path;
}

export async function listDirectory({
  path,
  showHidden,
}: RpcInput<typeof listDirectoryRpc>): Promise<RpcOutput<typeof listDirectoryRpc>> {
  const absolute = resolve(expandHome(path));
  const names = (await readdir(absolute)).filter((name) => showHidden || !name.startsWith("."));
  const listed = await Promise.all(
    names.map(async (name): Promise<FolderEntry | null> => {
      const entryPath = join(absolute, name);
      // stat follows symlinks; a broken link falls back to the link itself. An entry that
      // vanished since readdir is skipped rather than failing the whole listing.
      const info = await stat(entryPath)
        .catch(() => lstat(entryPath))
        .catch(() => null);
      if (!info) return null;
      return {
        name,
        path: entryPath,
        kind: info.isDirectory() ? ("directory" as const) : ("file" as const),
        size: info.size,
        modifiedAt: info.mtimeMs,
      };
    }),
  );
  const entries = listed.filter((entry): entry is FolderEntry => entry !== null);
  const parent = dirname(absolute);
  return {
    path: absolute,
    parent: parent === absolute ? null : parent,
    home: homedir(),
    platform: process.platform,
    entries,
  };
}

const SEARCH_LIMIT = 100;
const SEARCH_ENTRY_BUDGET = 50_000;
const SEARCH_TIME_BUDGET_MS = 2_000;
// Never worth walking for a name search, and usually enormous.
const SEARCH_SKIPPED_DIRECTORIES = new Set(["node_modules", ".git"]);

/** Lower is better; null when `query` is not a case-insensitive subsequence of `text`. */
function matchScore(text: string, query: string): number | null {
  const haystack = text.toLowerCase();
  const index = haystack.indexOf(query);
  if (index === 0) return 0;
  if (index > 0) return 1;
  let position = 0;
  for (const char of query) {
    position = haystack.indexOf(char, position);
    if (position === -1) return null;
    position += 1;
  }
  return 2;
}

/** Breadth-first name search under `root`, so shallow matches come first. */
export async function search({
  root,
  query,
  showHidden,
}: RpcInput<typeof searchRpc>): Promise<RpcOutput<typeof searchRpc>> {
  const base = resolve(expandHome(root));
  const needle = query.trim().toLowerCase();
  // A query with a slash matches the relative path, otherwise the name.
  const matchPath = needle.includes("/");
  const deadline = Date.now() + SEARCH_TIME_BUDGET_MS;
  const found: { score: number; entry: FolderEntry & { directory: string } }[] = [];
  const queue = [base];
  let visited = 0;
  let truncated = false;
  const overBudget = () => visited >= SEARCH_ENTRY_BUDGET || Date.now() > deadline;
  walk: while (queue.length > 0) {
    // Checked per directory too, so a run of empty or unreadable folders cannot outlast it.
    if (overBudget()) {
      truncated = true;
      break;
    }
    const directory = queue.shift() as string;
    const dirents = await readdir(directory, { withFileTypes: true }).catch(() => []);
    for (const dirent of dirents) {
      if (overBudget()) {
        truncated = true;
        break walk;
      }
      visited += 1;
      if (!showHidden && dirent.name.startsWith(".")) continue;
      const entryPath = join(directory, dirent.name);
      const isDirectory = dirent.isDirectory();
      // Symlinks are not followed while walking.
      if (isDirectory && !SEARCH_SKIPPED_DIRECTORIES.has(dirent.name)) queue.push(entryPath);
      const relativePath = relative(base, entryPath);
      const score = matchScore(matchPath ? relativePath : dirent.name, needle);
      if (score === null) continue;
      // A matching symlink takes its target's kind, as in folders.list.
      const isLinkedDirectory =
        dirent.isSymbolicLink() &&
        (await stat(entryPath).then(
          (target) => target.isDirectory(),
          () => false,
        ));
      found.push({
        score,
        entry: {
          name: dirent.name,
          path: entryPath,
          kind: isDirectory || isLinkedDirectory ? "directory" : "file",
          size: 0,
          modifiedAt: 0,
          directory: dirname(relativePath) === "." ? "" : dirname(relativePath),
        },
      });
    }
  }
  found.sort((a, b) => a.score - b.score || a.entry.path.length - b.entry.path.length);
  if (found.length > SEARCH_LIMIT) truncated = true;
  return { matches: found.slice(0, SEARCH_LIMIT).map(({ entry }) => entry), truncated };
}

// The same editor IDs Paseo's "Open in" menu stores. App names and CLIs follow its desktop targets.
const EDITORS: Record<string, { macApps: string[]; commands: string[] }> = {
  vscode: { macApps: ["Visual Studio Code"], commands: ["code"] },
  "vscode-insiders": {
    macApps: ["Visual Studio Code - Insiders"],
    commands: ["code-insiders"],
  },
  vscodium: { macApps: ["VSCodium"], commands: ["codium"] },
  cursor: { macApps: ["Cursor"], commands: ["cursor"] },
  zed: { macApps: ["Zed"], commands: ["zed", "zeditor"] },
  antigravity: {
    macApps: ["Antigravity IDE", "Antigravity"],
    commands: ["antigravity-ide", "antigravity"],
  },
};

const FILE_MANAGERS = new Set(["finder", "file-manager", "explorer"]);

function findCommand(names: string[]): string | null {
  const dirs = (process.env.PATH ?? "").split(delimiter).filter(Boolean);
  for (const name of names) {
    for (const dir of dirs) {
      const candidate = join(dir, name);
      if (existsSync(candidate)) return candidate;
    }
  }
  return null;
}

function hasMacApp(name: string): boolean {
  return [join("/Applications", `${name}.app`), join(homedir(), "Applications", `${name}.app`)].some(
    (path) => existsSync(path),
  );
}

function launch(command: string, args: string[]): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(command, args, { detached: true, stdio: "ignore" });
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolvePromise();
    });
  });
}

export async function openLocal({
  editorId,
  path,
}: RpcInput<typeof openLocalRpc>): Promise<RpcOutput<typeof openLocalRpc>> {
  const target = resolve(expandHome(path));
  const mac = process.platform === "darwin";
  if (FILE_MANAGERS.has(editorId)) {
    const isDirectory = statSync(target).isDirectory();
    if (mac) {
      await launch("open", isDirectory ? [target] : ["-R", target]);
    } else {
      await launch("xdg-open", [isDirectory ? target : dirname(target)]);
    }
    return { opened: true };
  }
  const editor = EDITORS[editorId];
  if (!editor) throw new Error(`Unsupported editor: ${editorId}`);
  const app = mac ? editor.macApps.find(hasMacApp) : undefined;
  if (app) {
    await launch("open", ["-a", app, target]);
    return { opened: true };
  }
  const command = findCommand(editor.commands);
  if (!command) throw new Error(`${editorId} is not installed on this host`);
  await launch(command, [target]);
  return { opened: true };
}
