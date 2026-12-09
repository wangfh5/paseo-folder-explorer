import type { PluginClientContext, PluginWorkspaceLayout } from "@getpaseo/plugin/client";
import { FoldersPanel, folderPanelParams } from "./client/folders-panel";

const PANEL_ID = "folders";

function showFolders(layout: PluginWorkspaceLayout, path?: string) {
  layout.open(
    { panelId: PANEL_ID, params: path ? { path } : {} },
    { placement: { type: "explorer" } },
  );
  layout.explorer.show();
}

export default function contribute(client: PluginClientContext) {
  client.addWorkspacePanel({
    id: PANEL_ID,
    title: "Folders",
    icon: "FolderTree",
    locations: ["explorer"],
    params: folderPanelParams,
    // One Folders tab per workspace; a new path retargets it.
    identity: () => PANEL_ID,
    Component: FoldersPanel,
  });
  client.addSlashCommand({
    name: "folder",
    description: "Browse a folder in the Folders tab, even outside the workspace",
    argumentHint: "<path>",
    context: "workspace",
    onSubmit({ args, workspaceLayout }) {
      showFolders(workspaceLayout, args.trim() || undefined);
    },
  });
  client.addCommandCenterItem({
    id: "open-folders",
    title: "Open Folders tab",
    icon: "FolderTree",
    keywords: ["folder", "browse", "explorer", "files"],
    context: "workspace",
    onSelect({ workspaceLayout }) {
      showFolders(workspaceLayout);
    },
  });
  return () => {};
}
