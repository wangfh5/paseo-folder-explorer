# Paseo Folder Explorer

[简体中文](README.zh-CN.md)

Open any folder on your machine in the workspace Explorer, in a **Folders** tab that looks exactly like Paseo's built-in Files tab.

Paseo's Files tab only shows the current workspace. Folder Explorer adds a second tree for everything else: a dataset, a shared drive, a sibling repository, your notes. It sits next to Files and Changes, so you never leave the workspace you are working in.

## Highlights

### Native UI

The Folders tab is drawn with the same material file icons, row height, indent guides, hover and selection colors, sort control, search field, and context menu as the built-in Files tab, in light and dark themes. Put the two side by side and the only differences are the breadcrumbs and the navigation buttons.

![The built-in Files tab next to the Folders tab, showing the same folder](docs/images/native-ui.webp)

### Open in your IDE, from anywhere

Every folder row, every breadcrumb segment, and the toolbar's button for the current folder open in the editor you picked in Paseo's **Open in** menu. When the daemon runs on your computer, the editor starts locally. When Paseo reaches the host over SSH, the folder opens through the editor's Remote-SSH link, as Paseo's own Open in does. VS Code, VS Code Insiders, VSCodium, Cursor, Antigravity, and Zed are supported, and **Reveal in Finder** (or your file manager) is one click away.

![Open in VS Code from a folder's context menu, a breadcrumb's context menu, and the toolbar](docs/images/open-in-ide.webp)

### Breadcrumb navigation

A breadcrumb bar shows where you are. Click any segment to jump up to it, or right-click it for the same folder actions as a row. Long paths scroll and keep the current folder in view.

![Breadcrumbs for a deep path in light and dark themes](docs/images/breadcrumbs.webp)

### Open any folder, in any workspace

Browse anything the daemon user can read, without creating or switching workspaces:

- Type a path that starts with `/` or `~` in the search field and press Enter.
- Run `/folder <path>` in a composer, or **Open Folders tab** in the Command Center.
- Go up with the parent button or a breadcrumb, back to the workspace folder, or to a recently opened folder.
- Right-click a folder and choose **Set as root**.

Files open in Paseo's own file viewer, next to your agents.

![Browsing /tmp/datasets/survey-2025 from the analysis-app workspace, with a path typed into the search field](docs/images/any-folder.webp)

## More

- **Search** finds files and folders under the current folder by name, or by relative path when the query contains `/`.
- **Sort** by name, modified time, or size, with folders first, from the **Name** control.
- **Copy path** and **Copy relative path** on every folder and file.
- **Read-only.** The plugin never creates, renames, moves, or deletes files.
- Works in the desktop, web, and mobile apps. On phones and narrow windows, the navigation buttons fold into one **…** menu and the context menu opens as a sheet.

## Requirements

- Paseo 0.20.2 or later.
- Opening editors needs the desktop or web app, with the daemon on the same computer or added as an SSH host.

## Installation

Plugins are trusted, unsandboxed code. Review the source and make sure plugins are enabled on your daemon, then:

```sh
paseo plugin add wangfh5/folder-explorer
paseo plugin ls
```

To work on a local checkout:

```sh
npm ci
npm run typecheck
paseo plugin add /absolute/path/to/paseo-folder-explorer
```

After editing the source, run `paseo plugin reload folder-explorer`.

## How it works

- The daemon side lists folders and runs searches with Node's file system API, under the daemon user's permissions. Search is breadth-first, skips `node_modules` and `.git`, does not read `.gitignore`, and stops after 100 results or two seconds.
- The tab is a workspace panel registered for the Explorer. Files open in Paseo's file panel (`paseo/file`).
- Paseo does not pass plugins the Files tree's hover, guide, and toolbar colors or the chosen editor. The plugin uses Paseo's default light and dark values for those colors, so a custom theme can differ slightly in those spots. It reads the editor choice and host connections from the app's local storage. If a Paseo update changes that storage, the plugin falls back to VS Code or hides **Open in**.
- Folder links in agent replies keep Paseo's built-in behavior. Use `/folder` to show one in the tab.

## License

[MIT](LICENSE). File icons come from [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme) (MIT), toned the way Paseo tones them. The plugin icon uses [Lucide](https://lucide.dev)'s folder-tree (ISC). The Remote-SSH link format and style values follow Paseo (Apache-2.0). See [LICENSE](LICENSE) for the notices.

Unofficial: this project is not affiliated with Paseo.
