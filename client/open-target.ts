import { readAppStorage } from "./web";

// Paseo keeps these in the app's own storage; the plugin API does not expose them. If a Paseo
// update renames them, `resolveOpenTarget` falls back to VS Code or hides the editor entry.
const PREFERRED_EDITOR_KEY = "@paseo:preferred-editor";
const HOST_REGISTRY_KEY = "@paseo:daemon-registry";
const FALLBACK_EDITOR = "vscode";

const EDITOR_LABELS: Record<string, string> = {
  vscode: "VS Code",
  "vscode-insiders": "VS Code Insiders",
  vscodium: "VSCodium",
  cursor: "Cursor",
  zed: "Zed",
  antigravity: "Antigravity",
};

// Editors that open folders on an SSH host through their own Remote-SSH URL scheme.
const REMOTE_SSH_SCHEMES: Record<string, string> = {
  vscode: "vscode",
  "vscode-insiders": "vscode-insiders",
  vscodium: "vscodium",
  cursor: "cursor",
  antigravity: "antigravity-ide",
  zed: "zed",
};

export type HostAccess = { kind: "local" } | { kind: "ssh"; host: string } | { kind: "none" };

export interface OpenTarget {
  editorId: string;
  label: string;
}

interface StoredConnection {
  type?: unknown;
  host?: unknown;
  endpoint?: unknown;
}

function isLoopback(endpoint: string): boolean {
  return /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(endpoint.trim());
}

/** How this app reaches the daemon: on this computer, over SSH, or neither (no editor opening). */
export function readHostAccess(serverId: string): HostAccess {
  const raw = readAppStorage(HOST_REGISTRY_KEY);
  if (!raw) return { kind: "none" };
  let hosts: unknown;
  try {
    hosts = JSON.parse(raw);
  } catch {
    return { kind: "none" };
  }
  if (!Array.isArray(hosts)) return { kind: "none" };
  const profile = hosts.find(
    (host): host is { connections?: StoredConnection[] } =>
      typeof host === "object" && host !== null && Reflect.get(host, "serverId") === serverId,
  );
  const connections = Array.isArray(profile?.connections) ? profile.connections : [];
  for (const connection of connections) {
    if (connection.type === "directSocket" || connection.type === "directPipe") {
      return { kind: "local" };
    }
    if (
      connection.type === "directTcp" &&
      typeof connection.endpoint === "string" &&
      isLoopback(connection.endpoint)
    ) {
      return { kind: "local" };
    }
  }
  for (const connection of connections) {
    if (connection.type === "remoteSsh" && typeof connection.host === "string") {
      return { kind: "ssh", host: connection.host };
    }
  }
  return { kind: "none" };
}

/** The editor chosen in the workspace header's "Open in" menu for this project. */
export function readPreferredEditor(serverId: string, projectId: string | null): OpenTarget {
  const stored =
    (projectId && readAppStorage(`${PREFERRED_EDITOR_KEY}:${JSON.stringify([serverId, projectId])}`)) ||
    readAppStorage(PREFERRED_EDITOR_KEY);
  const editorId = stored?.trim() || FALLBACK_EDITOR;
  return { editorId, label: EDITOR_LABELS[editorId] ?? editorId };
}

export function supportsRemoteSsh(editorId: string): boolean {
  return editorId in REMOTE_SSH_SCHEMES;
}

export function canOpenLocally(editorId: string): boolean {
  return editorId in EDITOR_LABELS;
}

function encodePath(value: string): string {
  return value.split("/").map(encodeURIComponent).join("/");
}

/** Same URL Paseo desktop builds for Remote-SSH folders. `path` is an absolute POSIX path. */
export function buildRemoteSshUrl(editorId: string, host: string, path: string): string {
  const scheme = REMOTE_SSH_SCHEMES[editorId];
  if (!scheme) throw new Error(`${editorId} cannot open SSH hosts`);
  if (scheme === "zed") {
    const at = host.lastIndexOf("@");
    const destination =
      at === -1
        ? encodeURIComponent(host)
        : `${encodeURIComponent(host.slice(0, at))}@${encodeURIComponent(host.slice(at + 1))}`;
    return `zed://ssh/${destination}${encodePath(path)}`;
  }
  // Remote-SSH splits the authority on "+", so such a destination goes hex-encoded JSON.
  const at = host.lastIndexOf("@");
  const destination = host.includes("+")
    ? Array.from(
        new TextEncoder().encode(
          JSON.stringify(
            at === -1
              ? { hostName: host }
              : { hostName: host.slice(at + 1), user: host.slice(0, at) },
          ),
        ),
        (byte) => byte.toString(16).padStart(2, "0"),
      ).join("")
    : host;
  return `${scheme}://vscode-remote/ssh-remote+${encodeURIComponent(destination)}${encodePath(path)}?windowId=_blank`;
}
