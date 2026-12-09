import type { RpcOutput } from "@getpaseo/plugin";
import {
  openExternalUrl,
  type PluginWorkspacePanelProps,
  useRpc,
  useTabState,
  useWorkspace,
  useWorkspaceLayout,
} from "@getpaseo/plugin/client";
import {
  copyText,
  FlatList,
  Icon,
  Modal,
  ScrollView,
  TextInput,
  useToast,
} from "@getpaseo/plugin/client/ui";
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { Fragment, type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  type GestureResponderEvent,
  Pressable,
  type ScrollView as NativeScrollView,
  type TextInput as NativeTextInput,
  Text,
  type TextStyle,
  View,
  type ViewStyle,
} from "react-native";
import { z } from "zod";
import { type FolderEntry, listDirectoryRpc, openLocalRpc, searchRpc } from "../shared/contracts";
import { fileIconSvg } from "./file-icons";
import {
  MENU_WIDTH,
  type NativeColors,
  nativeColors,
  nativeSizes,
  TREE_ICON,
  TREE_INDENT,
  TREE_PADDING_LEFT,
} from "./native";
import {
  buildRemoteSshUrl,
  canOpenLocally,
  readHostAccess,
  readPreferredEditor,
  supportsRemoteSsh,
} from "./open-target";

export const folderPanelParams = z.object({ path: z.string().optional() });
export type FolderPanelParams = z.infer<typeof folderPanelParams>;

const SORTS = ["name", "modified", "size"] as const;
type Sort = (typeof SORTS)[number];
const SORT_LABELS: Record<Sort, string> = { name: "Name", modified: "Modified", size: "Size" };

const stateSchema = z.object({
  root: z.string().nullable(),
  expanded: z.array(z.string()),
  showHidden: z.boolean(),
  recent: z.array(z.string()),
  sort: z.enum(SORTS).optional(),
  // The panel `revision` whose `params.path` was applied, so remounts do not re-apply it.
  appliedRevision: z.number().optional(),
});
type PanelState = z.infer<typeof stateSchema>;
const DEFAULT_STATE: PanelState = { root: null, expanded: [], showHidden: true, recent: [] };
const RECENT_LIMIT = 10;
const SEARCH_DEBOUNCE_MS = 100;

type Sizes = ReturnType<typeof nativeSizes>;
type Listing = RpcOutput<typeof listDirectoryRpc>;

interface MenuItem {
  id: string;
  label: string;
  icon: string;
  onSelect(): void;
}
interface MenuState {
  title: string;
  pageX: number;
  pageY: number;
  groups: MenuItem[][];
}
interface TreeRow {
  entry: FolderEntry;
  depth: number;
  expanded: boolean;
  loading: boolean;
  /** Set when this expanded folder could not be listed; pressing the row retries. */
  error?: { message: string; retry(): void };
}

// Web-only style keys (outline, userSelect, cursor, boxShadow) that React Native's types omit.
function webStyle(style: Record<string, unknown>): ViewStyle & TextStyle {
  return style as ViewStyle & TextStyle;
}

// react-native-web reports hover in the Pressable state; native types omit it.
function hoveredOf(state: object): boolean {
  return (state as { hovered?: boolean }).hovered === true;
}

// react-native-web forwards onContextMenu to the DOM; React Native's types do not declare it.
type ContextMenuEvent = { preventDefault(): void; nativeEvent: { pageX: number; pageY: number } };
function contextMenuProps(handler: (event: ContextMenuEvent) => void): Record<never, never> {
  return { onContextMenu: handler };
}
const suppressContextMenu = contextMenuProps((event) => event.preventDefault());

const fileIcons = new Map<string, { svg: string }>();
function fileIcon(name: string): { svg: string } {
  const svg = fileIconSvg(name);
  let icon = fileIcons.get(svg);
  if (!icon) {
    icon = { svg };
    fileIcons.set(svg, icon);
  }
  return icon;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function compareEntries(sort: Sort) {
  return (a: FolderEntry, b: FolderEntry) => {
    if (a.kind !== b.kind) return a.kind === "directory" ? -1 : 1;
    if (sort === "modified") return b.modifiedAt - a.modifiedAt;
    if (sort === "size") return b.size - a.size;
    return a.name.localeCompare(b.name);
  };
}

function parentOf(path: string): string {
  return path.slice(0, path.lastIndexOf("/")) || "/";
}

function isWithin(path: string, root: string): boolean {
  return path === root || path.startsWith(root.endsWith("/") ? root : `${root}/`);
}

/** `path` relative to `root`, with `..` for the parts of `root` it is not inside. */
function relativeTo(path: string, root: string): string {
  const from = root.split("/").filter(Boolean);
  const to = path.split("/").filter(Boolean);
  let common = 0;
  while (common < from.length && common < to.length && from[common] === to[common]) common += 1;
  const parts = [...from.slice(common).map(() => ".."), ...to.slice(common)];
  return parts.join("/") || ".";
}

function tildePath(path: string, home: string | undefined): string {
  return home && isWithin(path, home) ? `~${path.slice(home.length)}` : path;
}

/** The root's ancestors, starting at `~` when it is inside the home folder, else at `/`. */
function breadcrumbSegments(root: string, home: string | undefined) {
  const inHome = home !== undefined && isWithin(root, home);
  const base = inHome ? home : "/";
  const segments = [{ label: inHome ? "~" : "/", path: base }];
  let path = base === "/" ? "" : base;
  for (const name of root.slice(base.length).split("/").filter(Boolean)) {
    path = `${path}/${name}`;
    segments.push({ label: name, path });
  }
  return segments;
}

const FILE_MANAGER_NAMES: Record<string, string> = {
  darwin: "Finder",
  win32: "Explorer",
};

export function FoldersPanel({
  theme,
  layout,
  host,
  workspaceId,
  params,
  revision,
  tab,
}: PluginWorkspacePanelProps<FolderPanelParams>) {
  const colors = useMemo(() => nativeColors(theme), [theme]);
  const sizes = useMemo(() => nativeSizes(layout.compact), [layout.compact]);
  const styles = useMemo(() => createStyles(colors, sizes), [colors, sizes]);
  const toast = useToast();
  const queryClient = useQueryClient();
  const listDirectory = useRpc(listDirectoryRpc);
  const openLocal = useRpc(openLocalRpc);
  const searchFolders = useRpc(searchRpc);
  const workspaceLayout = useWorkspaceLayout(workspaceId);
  const workspace = useWorkspace(workspaceId, ({ directory, projectId }) => ({
    directory,
    projectId,
  }));
  const [state, setState] = useTabState(tab, stateSchema, DEFAULT_STATE);
  const root = state.root ?? workspace?.directory ?? "~";
  const sort = state.sort ?? "name";
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);

  // Keep the latest state in a ref so callbacks never write back a stale copy.
  const stateRef = useRef(state);
  stateRef.current = state;
  const update = (patch: Partial<PanelState>) => setState({ ...stateRef.current, ...patch });

  // Only the latest navigation may apply; an earlier, slower listing must not win.
  const navigation = useRef(0);
  const openRoot = async (path: string, extra: Partial<PanelState> = {}) => {
    const request = ++navigation.current;
    const { showHidden } = stateRef.current;
    try {
      const listing = await queryClient.fetchQuery({
        queryKey: ["folders", host.id, path, showHidden],
        queryFn: () => listDirectory({ path, showHidden }),
      });
      if (request !== navigation.current) return;
      const resolved = listing.path;
      const recent = [resolved, ...stateRef.current.recent.filter((item) => item !== resolved)];
      update({ ...extra, root: resolved, expanded: [], recent: recent.slice(0, RECENT_LIMIT) });
      setSelected(null);
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  // A path sent with workspaceLayout.open (/folder, folder links) becomes the root once.
  // biome-ignore lint/correctness/useExhaustiveDependencies: re-run only on new deliveries
  useEffect(() => {
    if (!params.path || stateRef.current.appliedRevision === revision) return;
    update({ appliedRevision: revision });
    void openRoot(params.path, { appliedRevision: revision });
  }, [revision, params.path]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(query.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);

  // The root listing plus every expanded folder whose ancestors are all expanded too.
  const expanded = useMemo(() => new Set(state.expanded), [state.expanded]);
  const visibleDirectories = useMemo(() => {
    const paths = [root];
    for (const path of state.expanded) {
      if (path === root || !isWithin(path, root)) continue;
      let parent = parentOf(path);
      while (parent !== root && expanded.has(parent)) parent = parentOf(parent);
      if (parent === root) paths.push(path);
    }
    return paths;
  }, [root, state.expanded, expanded]);
  const listings = useQueries({
    queries: visibleDirectories.map((path) => ({
      queryKey: ["folders", host.id, path, state.showHidden],
      queryFn: () => listDirectory({ path, showHidden: state.showHidden }),
    })),
  });
  const listingByPath = new Map<string, (typeof listings)[number]>();
  visibleDirectories.forEach((path, index) => listingByPath.set(path, listings[index]));
  const rootListing = listingByPath.get(root);
  const home = rootListing?.data?.home;
  const platform = rootListing?.data?.platform;

  const rows: TreeRow[] = [];
  const pushChildren = (listing: Listing, depth: number) => {
    for (const entry of [...listing.entries].sort(compareEntries(sort))) {
      const isOpen = entry.kind === "directory" && expanded.has(entry.path);
      const child = isOpen ? listingByPath.get(entry.path) : undefined;
      rows.push({
        entry,
        depth,
        expanded: isOpen,
        loading: Boolean(child?.isPending),
        error: child?.isError
          ? { message: errorMessage(child.error), retry: () => void child.refetch() }
          : undefined,
      });
      if (child?.data) pushChildren(child.data, depth + 1);
    }
  };
  if (rootListing?.data) pushChildren(rootListing.data, 0);

  const trimmedQuery = query.trim();
  const pathMode = trimmedQuery.startsWith("/") || trimmedQuery.startsWith("~");
  const searching = debouncedQuery.length > 0 && !pathMode;
  const searchQuery = useQuery({
    queryKey: ["folders-search", host.id, root, debouncedQuery, state.showHidden],
    queryFn: () => searchFolders({ root, query: debouncedQuery, showHidden: state.showHidden }),
    enabled: searching,
    placeholderData: (previous) => previous,
    staleTime: 0,
    retry: false,
  });

  const toggle = (path: string) => {
    const current = stateRef.current.expanded;
    update({
      expanded: current.includes(path)
        ? current.filter((item) => !isWithin(item, path))
        : [...current, path],
    });
  };

  const openFile = (path: string, beside = false) => {
    try {
      workspaceLayout.open(
        { panelId: "paseo/file", params: { path } },
        beside ? { placement: { type: "beside" } } : undefined,
      );
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const pressEntry = (entry: FolderEntry) => {
    setSelected(entry.path);
    if (entry.kind === "directory") toggle(entry.path);
    else openFile(entry.path);
  };

  // A search match: open a file, or expand the tree down to a folder and select it.
  const pressMatch = (entry: FolderEntry) => {
    setQuery("");
    setSelected(entry.path);
    if (entry.kind === "file") {
      openFile(entry.path);
      return;
    }
    const chain: string[] = [];
    for (let path = entry.path; path !== root && isWithin(path, root); path = parentOf(path)) {
      chain.push(path);
    }
    update({ expanded: [...new Set([...stateRef.current.expanded, ...chain])] });
  };

  const submitPath = () => {
    if (!pathMode) return;
    setQuery("");
    void openRoot(trimmedQuery);
  };

  // "Open in <editor>" for a folder, or null when this app cannot open editors on the host.
  const editorItem = (path: string): MenuItem | null => {
    const access = readHostAccess(host.id);
    const editor = readPreferredEditor(host.id, workspace?.projectId ?? null);
    const fail = (error: unknown) => toast.error(errorMessage(error));
    const base = { id: "editor", label: `Open in ${editor.label}`, icon: "ExternalLink" };
    if (access.kind === "local" && canOpenLocally(editor.editorId)) {
      return {
        ...base,
        onSelect: () => void openLocal({ editorId: editor.editorId, path }).catch(fail),
      };
    }
    if (access.kind === "ssh" && supportsRemoteSsh(editor.editorId)) {
      return {
        ...base,
        onSelect: () =>
          void openExternalUrl(buildRemoteSshUrl(editor.editorId, access.host, path)).catch(fail),
      };
    }
    return null;
  };

  const copy = (text: string) =>
    void copyText(text).then(
      () => toast.show("Copied", { variant: "success" }),
      (error) => toast.error(errorMessage(error)),
    );

  // Paseo's read-only file actions in its order and groups, plus "Set as root".
  const entryMenu = (entry: FolderEntry): MenuItem[][] => {
    const open: MenuItem[] = [];
    if (entry.kind === "directory") {
      if (expanded.has(entry.path)) {
        open.push({
          id: "collapse",
          label: "Collapse folder",
          icon: "FolderMinus",
          onSelect: () => toggle(entry.path),
        });
      }
      const editor = editorItem(entry.path);
      if (editor) open.push(editor);
      open.push({
        id: "root",
        label: "Set as root",
        icon: "FolderInput",
        onSelect: () => void openRoot(entry.path),
      });
    } else {
      open.push({
        id: "side",
        label: "Open to the side",
        icon: "ArrowRightToLine",
        onSelect: () => openFile(entry.path, true),
      });
    }
    const reference: MenuItem[] = [
      { id: "copy", label: "Copy path", icon: "Copy", onSelect: () => copy(entry.path) },
      {
        id: "copy-relative",
        label: "Copy relative path",
        icon: "Copy",
        onSelect: () => copy(relativeTo(entry.path, root)),
      },
    ];
    if (readHostAccess(host.id).kind === "local") {
      reference.push({
        id: "reveal",
        label: `Reveal in ${FILE_MANAGER_NAMES[platform ?? ""] ?? "Files"}`,
        icon: "FolderOpen",
        onSelect: () =>
          void openLocal({ editorId: "finder", path: entry.path }).catch((error) =>
            toast.error(errorMessage(error)),
          ),
      });
    }
    return [open, reference];
  };

  const showMenu = (title: string, pageX: number, pageY: number, groups: MenuItem[][]) =>
    setMenu({ title, pageX, pageY, groups: groups.filter((group) => group.length > 0) });

  const onRecent = (event: GestureResponderEvent) =>
    showMenu("Recent folders", event.nativeEvent.pageX, event.nativeEvent.pageY, [
      state.recent.length > 0
        ? state.recent.map((path) => ({
            id: path,
            label: tildePath(path, home),
            icon: "Folder",
            onSelect: () => void openRoot(path),
          }))
        : [{ id: "none", label: "No recent folders", icon: "History", onSelect: () => {} }],
    ]);

  // The compact toolbar's overflow: navigation, the editor, then recent folders.
  const onFolderActions = (event: GestureResponderEvent) => {
    const navigate: MenuItem[] = [];
    if (parent) {
      navigate.push({
        id: "parent",
        label: "Parent folder",
        icon: "ArrowUp",
        onSelect: () => void openRoot(parent),
      });
    }
    if (workspace) {
      navigate.push({
        id: "workspace",
        label: "Workspace folder",
        icon: "House",
        onSelect: () => void openRoot(workspace.directory),
      });
    }
    if (rootEditor) navigate.push({ ...rootEditor, onSelect: () => editorItem(root)?.onSelect() });
    const recent = state.recent.map((path) => ({
      id: path,
      label: tildePath(path, home),
      icon: "History",
      onSelect: () => void openRoot(path),
    }));
    showMenu("Folder actions", event.nativeEvent.pageX, event.nativeEvent.pageY, [
      navigate,
      recent,
    ]);
  };

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ["folders", host.id] });
    void queryClient.invalidateQueries({ queryKey: ["folders-search", host.id] });
  };

  const parent = rootListing?.data?.parent ?? null;
  const rootEditor = root.startsWith("/") ? editorItem(root) : null;
  const refreshing = listings.some((listing) => listing.isFetching && !listing.isPending);

  const renderRow = (row: TreeRow, match?: string) => (
    <TreeRowView
      row={row}
      match={match}
      selected={selected === row.entry.path}
      colors={colors}
      styles={styles}
      onPress={() => {
        if (match !== undefined) pressMatch(row.entry);
        else if (row.error) row.error.retry();
        else pressEntry(row.entry);
      }}
      onMenu={(pageX, pageY) => {
        setSelected(row.entry.path);
        showMenu(row.entry.name, pageX, pageY, entryMenu(row.entry));
      }}
    />
  );

  let body: ReactNode;
  if (pathMode) {
    body = (
      <View style={[styles.list, styles.searchContent]}>
        <Pressable
          accessibilityRole="button"
          onPress={submitPath}
          style={(pressState) => [
            styles.row,
            { paddingLeft: TREE_PADDING_LEFT },
            (hoveredOf(pressState) || pressState.pressed) && styles.rowActive,
          ]}
        >
          <View style={styles.entryInfo}>
            <View style={styles.entryIcon}>
              <Icon name="FolderInput" size={TREE_ICON} color={colors.foregroundMuted} />
            </View>
            <Text numberOfLines={1} style={[styles.matchName, styles.name]}>
              {trimmedQuery}
            </Text>
            <Text numberOfLines={1} style={styles.matchDirectory}>
              Open folder
            </Text>
          </View>
        </Pressable>
      </View>
    );
  } else if (searching) {
    const matches = searchQuery.data?.matches;
    if (searchQuery.isError) {
      body = (
        <View style={styles.centerState}>
          <Text style={styles.smallErrorText}>{errorMessage(searchQuery.error)}</Text>
          <OutlineButton label="Retry" styles={styles} onPress={() => void searchQuery.refetch()} />
        </View>
      );
    } else if (!matches) {
      body = (
        <View style={styles.searchState}>
          <ActivityIndicator size="small" color={colors.foregroundMuted} />
          <Text style={styles.smallText}>Searching files...</Text>
        </View>
      );
    } else if (matches.length === 0) {
      body = (
        <View style={styles.searchState}>
          <Text style={styles.smallText}>No matching files</Text>
        </View>
      );
    } else {
      body = (
        <FlatList
          style={styles.list}
          contentContainerStyle={styles.searchContent}
          data={matches}
          keyExtractor={(entry) => entry.path}
          renderItem={({ item }) =>
            renderRow({ entry: item, depth: 0, expanded: false, loading: false }, item.directory)
          }
        />
      );
    }
  } else if (rootListing?.isError) {
    const fallback = workspace?.directory;
    body = (
      <View style={styles.centerState}>
        <Text style={styles.errorText}>{errorMessage(rootListing.error)}</Text>
        <View style={styles.errorActions}>
          {fallback && fallback !== root ? (
            <OutlineButton label="Back" styles={styles} onPress={() => void openRoot(fallback)} />
          ) : null}
          <OutlineButton label="Retry" styles={styles} onPress={() => void rootListing.refetch()} />
        </View>
      </View>
    );
  } else if (!rootListing?.data) {
    body = (
      <View style={styles.centerState}>
        <ActivityIndicator size="small" color={colors.foregroundMuted} />
        <Text style={styles.loadingText}>Loading files...</Text>
      </View>
    );
  } else if (rows.length === 0) {
    body = (
      <View style={styles.centerState}>
        <Text style={styles.loadingText}>{state.showHidden ? "No files" : "No visible files"}</Text>
      </View>
    );
  } else {
    body = (
      <FlatList
        style={styles.list}
        contentContainerStyle={styles.entriesContent}
        data={rows}
        keyExtractor={(row) => row.entry.path}
        renderItem={({ item }) => renderRow(item)}
        initialNumToRender={24}
        maxToRenderPerBatch={40}
        windowSize={12}
      />
    );
  }

  return (
    <View style={styles.root} {...suppressContextMenu}>
      <View style={styles.toolbar}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Sort by ${SORT_LABELS[sort]}`}
          onPress={() => update({ sort: SORTS[(SORTS.indexOf(sort) + 1) % SORTS.length] })}
          style={(pressState) => [
            styles.sortTrigger,
            (hoveredOf(pressState) || pressState.pressed) && styles.sortTriggerHovered,
          ]}
        >
          <Text style={styles.sortText}>{SORT_LABELS[sort]}</Text>
          <Icon name="ChevronDown" size={12} color={colors.foregroundMuted} />
        </Pressable>
        <View style={styles.toolbarControls}>
          {layout.compact ? (
            // Phones and narrow windows have room for three touch-size buttons, as in Files.
            <ToolbarButton
              icon="Ellipsis"
              label="Folder actions"
              colors={colors}
              sizes={sizes}
              onPress={onFolderActions}
            />
          ) : (
            <>
            <ToolbarButton
              icon="ArrowUp"
              label="Parent folder"
              disabled={parent === null}
              colors={colors}
              sizes={sizes}
              onPress={() => parent && void openRoot(parent)}
            />
            <ToolbarButton
              icon="House"
              label="Workspace folder"
              disabled={!workspace}
              colors={colors}
              sizes={sizes}
              onPress={() => workspace && void openRoot(workspace.directory)}
            />
            <ToolbarButton
              icon="History"
              label="Recent folders"
              colors={colors}
              sizes={sizes}
              onPress={onRecent}
            />
            {rootEditor ? (
              <ToolbarButton
                icon="ExternalLink"
                label={rootEditor.label}
                colors={colors}
                sizes={sizes}
                onPress={() => editorItem(root)?.onSelect()}
              />
            ) : null}
            </>
          )}
          <ToolbarButton
            icon={state.showHidden ? "Eye" : "EyeOff"}
            label={state.showHidden ? "Hide hidden files" : "Show hidden files"}
            selected={!state.showHidden}
            colors={colors}
            sizes={sizes}
            onPress={() => update({ showHidden: !state.showHidden })}
          />
          <ToolbarButton
            icon={refreshing ? null : "RotateCw"}
            label={refreshing ? "Refreshing files" : "Refresh files"}
            disabled={refreshing}
            colors={colors}
            sizes={sizes}
            onPress={refresh}
          />
        </View>
      </View>
      {root.startsWith("/") ? (
        <Breadcrumbs
          root={root}
          home={home}
          colors={colors}
          onOpen={(path) => path !== root && void openRoot(path)}
          onMenu={(path, pageX, pageY) =>
            showMenu(
              path.slice(path.lastIndexOf("/") + 1) || path,
              pageX,
              pageY,
              entryMenu({ name: "", path, kind: "directory", size: 0, modifiedAt: 0 }),
            )
          }
        />
      ) : null}
      <View style={styles.filterRow}>
        <SearchField
          value={query}
          placeholder="Search files"
          colors={colors}
          sizes={sizes}
          onChangeText={setQuery}
          onSubmit={submitPath}
        />
      </View>
      {body}
      {menu ? (
        <ContextMenu
          menu={menu}
          compact={layout.compact}
          colors={colors}
          sizes={sizes}
          onClose={() => setMenu(null)}
        />
      ) : null}
    </View>
  );
}

function Breadcrumbs({
  root,
  home,
  colors,
  onOpen,
  onMenu,
}: {
  root: string;
  home: string | undefined;
  colors: NativeColors;
  onOpen(path: string): void;
  onMenu(path: string, pageX: number, pageY: number): void;
}) {
  const segments = useMemo(() => breadcrumbSegments(root, home), [root, home]);
  const scroller = useRef<NativeScrollView>(null);
  return (
    <ScrollView
      ref={scroller}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ flexGrow: 0, flexShrink: 0 }}
      contentContainerStyle={{ alignItems: "center", paddingHorizontal: 8, paddingTop: 6 }}
      // Keep the current folder in view when the path is wider than the panel.
      onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: false })}
    >
      {segments.map((segment, index) => {
        const current = index === segments.length - 1;
        return (
          <Fragment key={segment.path}>
            {index > 0 ? (
              <Icon name="ChevronRight" size={12} color={colors.foregroundExtraMuted} />
            ) : null}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={segment.path}
              onPress={() => onOpen(segment.path)}
              onLongPress={(event) =>
                onMenu(segment.path, event.nativeEvent.pageX, event.nativeEvent.pageY)
              }
              {...contextMenuProps((event) => {
                event.preventDefault();
                onMenu(segment.path, event.nativeEvent.pageX, event.nativeEvent.pageY);
              })}
              style={(pressState) => [
                { height: 22, paddingHorizontal: 4, borderRadius: 4, justifyContent: "center" },
                (hoveredOf(pressState) || pressState.pressed) && {
                  backgroundColor: colors.surfaceSidebarHover,
                },
              ]}
            >
              <Text
                numberOfLines={1}
                style={{
                  fontSize: 12,
                  color: current ? colors.foreground : colors.foregroundMuted,
                  ...webStyle({ userSelect: "none" }),
                }}
              >
                {segment.label}
              </Text>
            </Pressable>
          </Fragment>
        );
      })}
    </ScrollView>
  );
}

function TreeRowView({
  row,
  match,
  selected,
  colors,
  styles,
  onPress,
  onMenu,
}: {
  row: TreeRow;
  /** The folder of a search match, relative to the root; undefined for tree rows. */
  match?: string;
  selected: boolean;
  colors: NativeColors;
  styles: Styles;
  onPress(): void;
  onMenu(pageX: number, pageY: number): void;
}) {
  const { entry, depth } = row;
  const isMatch = match !== undefined;
  let icon: ReactNode;
  if (entry.kind === "file") {
    icon = <Icon icon={fileIcon(entry.name)} size={TREE_ICON} />;
  } else if (isMatch) {
    icon = <Icon name="Folder" size={TREE_ICON} color={colors.foregroundMuted} />;
  } else if (row.loading) {
    icon = (
      <View style={styles.spinner}>
        <ActivityIndicator size="small" color={colors.foregroundMuted} />
      </View>
    );
  } else {
    icon = (
      <View style={row.expanded ? styles.chevronExpanded : undefined}>
        <Icon name="ChevronRight" size={TREE_ICON} color={colors.foregroundExtraMuted} />
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={entry.name}
      accessibilityState={{ selected }}
      onPress={onPress}
      onLongPress={(event) => onMenu(event.nativeEvent.pageX, event.nativeEvent.pageY)}
      {...contextMenuProps((event) => {
        event.preventDefault();
        onMenu(event.nativeEvent.pageX, event.nativeEvent.pageY);
      })}
      style={(pressState) => [
        styles.row,
        { paddingLeft: TREE_PADDING_LEFT + depth * TREE_INDENT },
        (hoveredOf(pressState) || pressState.pressed || selected) && styles.rowActive,
      ]}
    >
      {(pressState) => (
        <>
          {Array.from({ length: depth }, (_, level) => (
            <View
              // biome-ignore lint/suspicious/noArrayIndexKey: one guide per ancestor level
              key={level}
              pointerEvents="none"
              style={[
                styles.indentGuide,
                { left: TREE_PADDING_LEFT + level * TREE_INDENT + (TREE_ICON - 1) / 2 },
              ]}
            />
          ))}
          <View style={styles.entryInfo}>
            <View style={styles.entryIcon}>{icon}</View>
            <Text
              numberOfLines={1}
              style={[
                isMatch ? styles.matchName : styles.entryName,
                styles.name,
                hoveredOf(pressState) && styles.nameHovered,
              ]}
            >
              {entry.name}
            </Text>
            {isMatch ? (
              <Text numberOfLines={1} ellipsizeMode="head" style={styles.matchDirectory}>
                {match}
              </Text>
            ) : null}
            {row.error ? (
              <Text numberOfLines={1} style={styles.rowError}>
                {row.error.message}
              </Text>
            ) : null}
          </View>
        </>
      )}
    </Pressable>
  );
}

function ToolbarButton({
  icon,
  label,
  selected,
  disabled,
  colors,
  sizes,
  onPress,
}: {
  /** null shows a spinner. */
  icon: string | null;
  label: string;
  selected?: boolean;
  disabled?: boolean;
  colors: NativeColors;
  sizes: Sizes;
  onPress(event: GestureResponderEvent): void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      hitSlop={8}
      onPress={onPress}
      style={(pressState) => [
        {
          width: sizes.toolbarButton,
          height: sizes.toolbarButton,
          borderRadius: 6,
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
        },
        (hoveredOf(pressState) || pressState.pressed || selected) && {
          backgroundColor: colors.interactionHighlight,
        },
        disabled && { opacity: 0.5 },
      ]}
    >
      {icon ? (
        <Icon name={icon} size={sizes.toolbarGlyph} color={colors.foregroundExtraMuted} />
      ) : (
        <View style={{ transform: [{ scale: 0.7 }] }}>
          <ActivityIndicator size="small" color={colors.foregroundExtraMuted} />
        </View>
      )}
    </Pressable>
  );
}

function SearchField({
  value,
  placeholder,
  colors,
  sizes,
  onChangeText,
  onSubmit,
}: {
  value: string;
  placeholder: string;
  colors: NativeColors;
  sizes: Sizes;
  onChangeText(text: string): void;
  onSubmit(): void;
}) {
  const input = useRef<NativeTextInput>(null);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const compact = sizes.clearButton !== 20;
  return (
    <Pressable
      onPress={() => input.current?.focus()}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      {...contextMenuProps(() => {})}
      style={[
        {
          flex: 1,
          minWidth: 0,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          minHeight: sizes.searchHeight,
          paddingHorizontal: 8,
          paddingVertical: sizes.searchPaddingVertical,
          borderRadius: 6,
          borderWidth: 1,
          borderColor: focused ? colors.borderFocus : hovered ? colors.borderAccent : "transparent",
          backgroundColor: colors.surface2,
          ...webStyle({ cursor: "text" }),
        },
        focused &&
          webStyle({
            outlineColor: colors.accent,
            outlineWidth: 2,
            outlineOffset: 1,
            outlineStyle: "solid",
          }),
      ]}
    >
      <Icon name="Search" size={14} color={colors.foregroundMuted} />
      <TextInput
        ref={input}
        value={value}
        onChangeText={onChangeText}
        onSubmitEditing={onSubmit}
        onKeyPress={(event) => {
          if (event.nativeEvent.key === "Escape") onChangeText("");
        }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        placeholder={placeholder}
        placeholderTextColor={colors.foregroundMuted}
        returnKeyType="search"
        autoCapitalize="none"
        autoCorrect={false}
        style={[
          { flex: 1, minWidth: 0, padding: 0, fontSize: 12, lineHeight: 17, color: colors.foreground },
          webStyle({ outlineWidth: 0, outlineStyle: "none" }),
        ]}
      />
      {value ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          onPress={() => onChangeText("")}
          style={(pressState) => [
            {
              width: sizes.clearButton,
              height: sizes.clearButton,
              borderRadius: 6,
              alignItems: "center",
              justifyContent: "center",
              marginRight: compact ? -8 : -2,
              marginVertical: compact ? -7.5 : -1.5,
            },
            (hoveredOf(pressState) || pressState.pressed) && {
              backgroundColor: colors.interactionHighlight,
            },
          ]}
        >
          <Icon name="X" size={12} color={colors.foregroundMuted} />
        </Pressable>
      ) : null}
    </Pressable>
  );
}

function ContextMenu({
  menu,
  compact,
  colors,
  sizes,
  onClose,
}: {
  menu: MenuState;
  compact: boolean;
  colors: NativeColors;
  sizes: Sizes;
  onClose(): void;
}) {
  const overlay = useRef<View>(null);
  const [frame, setFrame] = useState<{ left: number; top: number; width: number; height: number }>();
  const [menuHeight, setMenuHeight] = useState(0);

  const list = menu.groups.flatMap((group, index) => [
    ...(index > 0
      ? [
          <View
            key={`separator-${group[0]?.id}`}
            style={{ height: 1, marginVertical: 4, backgroundColor: colors.borderAccent }}
          />,
        ]
      : []),
    ...group.map((item) => (
      <Pressable
        key={item.id}
        accessibilityRole="menuitem"
        onPress={() => {
          onClose();
          item.onSelect();
        }}
        style={(pressState) => [
          {
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            minHeight: sizes.menuItemHeight,
            marginHorizontal: 4,
            paddingHorizontal: 8,
            paddingVertical: 4,
            borderWidth: 1,
            borderColor: "transparent",
            borderRadius: 6,
          },
          (hoveredOf(pressState) || pressState.pressed) && { backgroundColor: colors.surface2 },
        ]}
      >
        <View style={{ width: 16, alignItems: "center" }}>
          <Icon name={item.icon} size={14} color={colors.foregroundMuted} />
        </View>
        <Text
          numberOfLines={1}
          style={{ flex: 1, fontSize: 14, lineHeight: 18, color: colors.foreground }}
        >
          {item.label}
        </Text>
      </Pressable>
    )),
  ]);

  if (compact) {
    return (
      <Modal title={menu.title} open onOpenChange={(open) => !open && onClose()}>
        <Modal.Content contentContainerStyle={{ padding: 0, gap: 0, paddingVertical: 4 }}>
          {list}
        </Modal.Content>
      </Modal>
    );
  }

  // Below the cursor; above it when it does not fit and there is more room there; kept 8px
  // inside the panel. Paseo's context-menu rules, bounded by this panel instead of the window.
  let position: ViewStyle = { opacity: 0 };
  if (frame && menuHeight > 0) {
    const x = menu.pageX - frame.left;
    const y = menu.pageY - frame.top;
    const fitsBelow = y + 4 + menuHeight <= frame.height - 8;
    const top = !fitsBelow && y > frame.height - y ? y - 4 - menuHeight : y + 4;
    position = {
      left: Math.max(8, Math.min(x, frame.width - 8 - MENU_WIDTH)),
      top: Math.max(8, Math.min(top, frame.height - 8 - menuHeight)),
    };
  }

  return (
    <View
      ref={overlay}
      style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}
      onLayout={() =>
        overlay.current?.measureInWindow((left, top, width, height) =>
          setFrame({ left, top, width, height }),
        )
      }
    >
      <Pressable
        accessibilityLabel="Close menu"
        style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }}
        onPress={onClose}
        {...contextMenuProps((event) => {
          event.preventDefault();
          onClose();
        })}
      />
      <View
        onLayout={(event) => setMenuHeight(event.nativeEvent.layout.height)}
        style={[
          {
            position: "absolute",
            width: MENU_WIDTH,
            paddingVertical: 4,
            backgroundColor: colors.surface1,
            borderWidth: 1,
            borderColor: colors.borderAccent,
            borderRadius: 8,
            overflow: "hidden",
          },
          webStyle({
            boxShadow: colors.dark
              ? "0px 4px 8px rgba(0, 0, 0, 0.2)"
              : "0px 4px 16px rgba(0, 0, 0, 0.04)",
          }),
          position,
        ]}
      >
        {list}
      </View>
    </View>
  );
}

function OutlineButton({
  label,
  styles,
  onPress,
}: {
  label: string;
  styles: Styles;
  onPress(): void;
}) {
  return (
    <Pressable accessibilityRole="button" style={styles.outlineButton} onPress={onPress}>
      <Text style={styles.outlineButtonText}>{label}</Text>
    </Pressable>
  );
}

type Styles = ReturnType<typeof createStyles>;

function createStyles(colors: NativeColors, sizes: Sizes) {
  return {
    root: { flex: 1, backgroundColor: colors.surfaceSidebar } satisfies ViewStyle,
    toolbar: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      height: sizes.toolbarHeight,
      flexShrink: 0,
      paddingRight: sizes.toolbarTrailing,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
      backgroundColor: colors.surfaceSidebar,
    } satisfies ViewStyle,
    sortTrigger: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 4,
      marginLeft: 8,
      paddingHorizontal: 4,
      height: 24,
      borderRadius: 4,
    } satisfies ViewStyle,
    sortTriggerHovered: { backgroundColor: colors.surfaceSidebarHover } satisfies ViewStyle,
    sortText: { fontSize: 12, color: colors.foregroundMuted } satisfies TextStyle,
    toolbarControls: { flexDirection: "row", alignItems: "center", gap: 1 } satisfies ViewStyle,
    filterRow: { flexDirection: "row", paddingHorizontal: 6, paddingTop: 8 } satisfies ViewStyle,
    list: { flex: 1, minHeight: 0 } satisfies ViewStyle,
    entriesContent: { flexGrow: 1, paddingTop: 8, paddingBottom: 16 } satisfies ViewStyle,
    searchContent: { paddingTop: 8 } satisfies ViewStyle,
    row: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingVertical: 6,
      paddingRight: 8,
    } satisfies ViewStyle,
    rowActive: { backgroundColor: colors.surfaceSidebarHover } satisfies ViewStyle,
    indentGuide: {
      position: "absolute",
      top: 0,
      bottom: 0,
      width: 1,
      backgroundColor: colors.treeGuide,
    } satisfies ViewStyle,
    entryInfo: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      minWidth: 0,
    } satisfies ViewStyle,
    entryIcon: {
      width: TREE_ICON,
      height: TREE_ICON,
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
    } satisfies ViewStyle,
    chevronExpanded: { transform: [{ rotate: "90deg" }] } satisfies ViewStyle,
    spinner: { transform: [{ scale: 0.7 }] } satisfies ViewStyle,
    entryName: {
      flex: 1,
      fontSize: 14,
      color: colors.foreground,
      ...webStyle({ userSelect: "none" }),
    } satisfies TextStyle,
    matchName: {
      flexShrink: 1,
      minWidth: 0,
      fontSize: 14,
      color: colors.foreground,
      ...webStyle({ userSelect: "none" }),
    } satisfies TextStyle,
    name: { opacity: 0.76 } satisfies TextStyle,
    rowError: {
      flexShrink: 1,
      minWidth: 0,
      fontSize: 12,
      color: colors.statusDanger,
    } satisfies TextStyle,
    nameHovered: { opacity: 1 } satisfies TextStyle,
    matchDirectory: {
      flex: 1,
      minWidth: 0,
      fontSize: 12,
      color: colors.foregroundMuted,
      ...webStyle({ userSelect: "none" }),
    } satisfies TextStyle,
    centerState: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      padding: 16,
    } satisfies ViewStyle,
    searchState: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      gap: 12,
      padding: 16,
    } satisfies ViewStyle,
    loadingText: { fontSize: 14, color: colors.foregroundMuted, textAlign: "center" } satisfies TextStyle,
    smallText: { fontSize: 12, color: colors.foregroundMuted, textAlign: "center" } satisfies TextStyle,
    errorText: { fontSize: 14, color: colors.statusDanger, textAlign: "center" } satisfies TextStyle,
    smallErrorText: { fontSize: 12, color: colors.statusDanger, textAlign: "center" } satisfies TextStyle,
    errorActions: { flexDirection: "row", alignItems: "center", gap: 8 } satisfies ViewStyle,
    outlineButton: {
      borderRadius: 9999,
      borderWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 12,
      paddingVertical: 4,
    } satisfies ViewStyle,
    outlineButtonText: {
      fontSize: 14,
      fontWeight: "600",
      color: colors.foregroundMuted,
    } satisfies TextStyle,
  };
}
