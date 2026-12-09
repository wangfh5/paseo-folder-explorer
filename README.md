# Paseo Folder Explorer

[简体中文](README.zh-CN.md)

A [Paseo](https://paseo.sh) plugin that opens any folder on the host in the workspace Explorer, in a **Folders** tab that looks and works like the built-in Files tab.

Paseo's Files tab only lists the current workspace. Folder Explorer lets you browse a dataset, a shared drive, a sibling repository, or reference material from the workspace you are already in, without opening another workspace or leaving Paseo.

![The Folders tab next to Files and Changes, browsing a folder outside the workspace](docs/images/folders-tab.png)

## Features

- **Looks like Files.** The same material file icons, row spacing, indent guides, hover states, sort control, search field, and context menu as Paseo's Files tab, in light and dark themes, on desktop, web, and mobile.
- **Any folder on the host.** Open a folder with `/folder <path>`, the Command Center, the search field (type a path that starts with `/` or `~`), breadcrumbs, the parent and workspace buttons, recent folders, or **Set as root**.
- **Breadcrumbs.** Click a segment to move up. Right-click it for the folder actions.
- **Search.** Finds files and folders under the current folder by name, or by relative path when the query contains `/`.
- **Open in your editor.** Opens a folder, or the current folder from the toolbar, in the editor chosen in Paseo's Open in menu: locally when the daemon runs on your computer, or through Remote-SSH when Paseo reaches the host over SSH.
- **Read-only.** The plugin never creates, renames, moves, or deletes files.

<img src="docs/images/context-menu.png" alt="The context menu on a folder, with Open in, Set as root, and the copy actions" width="320">

![The Folders tab in the dark theme](docs/images/folders-tab-dark.png)

## Requirements

- Paseo 0.20.2 or later.
- Opening editors needs the desktop or web app, and the daemon either on the same computer or added as an SSH host. Supported editors: VS Code, VS Code Insiders, VSCodium, Cursor, Antigravity, and Zed. Finder (macOS) and the system file manager (Linux) are used for **Reveal**.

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

- The daemon side lists folders and runs searches with Node's file system API, under the daemon user's permissions. Search is breadth-first, skips `node_modules` and `.git`, and stops after 100 results or two seconds.
- The tab is a workspace panel registered for the Explorer. Files open in Paseo's own file panel (`paseo/file`).
- Paseo does not expose the Files tree's hover, guide, and toolbar colors or the chosen editor to plugins. The plugin uses Paseo's default light and dark values for those colors, and reads the editor choice and host connections from the app's local storage. If a Paseo update changes that storage, the plugin falls back to VS Code or hides **Open in**.
- Folder links in agent replies keep Paseo's built-in behavior; use `/folder` to show one in the tab.

## License

[MIT](LICENSE). File icons come from [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme) (MIT), toned the way Paseo tones them. The Remote-SSH link format follows Paseo's desktop app (Apache-2.0). See [LICENSE](LICENSE) for the notices.

Unofficial: this project is not affiliated with Paseo.
