Folder explorer adds a **Folders** tab to the workspace Explorer, next to Files and Changes. It opens any folder on the host, including folders outside the current workspace, so you can look through a dataset, a shared drive, a sibling repository, or reference material without leaving the workspace you are in.

## Native UI

The tab is drawn like the built-in Files tab: the same file icons, row height, indent guides, hover and selection colors, sort control, search field, and context menu, in light and dark themes. Click a folder to expand it, and a file to open it in Paseo's file viewer. **Name** switches the sort between name, modified time, and size, with folders first. The tab is read-only: it does not create, rename, move, or delete files.

## Open in your IDE, from anywhere

**Open in** appears on every folder's context menu, every breadcrumb's context menu, and the toolbar, where it opens the current folder. It uses the editor chosen in the workspace header's Open in menu. When the daemon runs on the same computer as the app, the plugin starts that editor on that computer. When the app reaches the daemon over SSH, it opens the folder through the editor's Remote-SSH link, as Paseo does for SSH hosts. VS Code, VS Code Insiders, VSCodium, Cursor, Antigravity, and Zed are supported. **Reveal in Finder** (or the system file manager) is available for local hosts. For other connections and in the mobile apps, the menu offers the copy actions instead.

## Breadcrumb navigation

Breadcrumbs above the search field show the current folder. Click a segment to move up to it, or right-click it for the folder actions. Long paths scroll, keeping the current folder in view.

## Open any folder

- Type a path that starts with `/` or `~` in the search field and press Enter, or run `/folder <path>` in a composer.
- Open the tab with **Open Folders tab** in the Command Center.
- Use the toolbar to go to the parent folder, the workspace folder, or a recently opened folder. On phones and narrow windows these are under the **…** button.
- Right-click a folder and choose **Set as root**.

The search field also finds files and folders under the current folder by name. Every row offers **Copy path** and **Copy relative path**.

## Requirements and limits

- Paseo 0.20.2 or later. Browsing works in the desktop, web, and mobile apps. Opening editors works in the desktop and web apps.
- Search walks the folder breadth-first and matches names, or relative paths when the query contains `/`. It skips `node_modules` and `.git`, does not read `.gitignore`, and stops after 100 results or two seconds.
- Paseo does not pass plugins the colors of the Files tree's hover, indent guides, and toolbar buttons, so the tab uses Paseo's default light and dark values for them. With a custom theme, these few colors can differ slightly from the Files tab.
- The context menu opens inside the tab rather than over the whole window.
- Folder links in agent replies keep Paseo's own behavior. Use `/folder` to show such a folder in the tab.

## Data and permissions

Listings and searches run in the plugin's daemon process with the daemon user's file permissions, and return names, sizes, and modification times to the app. Nothing is sent to other services. To match the Open in menu, the plugin reads two values the Paseo app keeps in its local storage: the chosen editor, and the type and SSH host of each saved host connection. These are not part of the plugin API, so a Paseo update may change them. The plugin then falls back to VS Code, or hides Open in.
