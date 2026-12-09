# Paseo Folder Explorer

[English](README.md)

一个 [Paseo](https://paseo.sh) 插件：在 workspace 的 Explorer 中打开主机上的任意文件夹。插件提供一个 **Folders** 标签页，外观和用法都与内置的 Files 标签页一致。

Paseo 的 Files 标签页只列出当前 workspace。有了 Folder Explorer，你可以在当前所在的 workspace 里浏览数据集、共享盘、相邻仓库或参考资料，无需另开 workspace，也不用离开 Paseo。

![Folders 标签页与 Files、Changes 并列，正在浏览 workspace 之外的文件夹](docs/images/folders-tab.png)

## 功能

- **与 Files 一致的外观。** 与 Paseo 的 Files 标签页相同的 material 文件图标、行距、缩进参考线、悬停效果、排序控件、搜索框和右键菜单，支持浅色和深色主题，以及桌面端、网页端和移动端。
- **主机上的任意文件夹。** 可以通过 `/folder <路径>`、命令中心、搜索框（输入以 `/` 或 `~` 开头的路径）、面包屑、上一级和 workspace 按钮、最近文件夹或 **Set as root** 打开文件夹。
- **面包屑。** 点击某一段跳到上层，右键可使用文件夹操作。
- **搜索。** 按名称查找当前文件夹下的文件和文件夹；查询中含 `/` 时按相对路径查找。
- **用编辑器打开。** 用 Paseo Open in 菜单中选定的编辑器打开某个文件夹，或通过工具栏打开当前文件夹：daemon 在本机时直接在本机打开，Paseo 通过 SSH 连接主机时经 Remote-SSH 打开。
- **只读。** 插件不会新建、重命名、移动或删除文件。

<img src="docs/images/context-menu.png" alt="文件夹上的右键菜单，包含 Open in、Set as root 和复制操作" width="320">

![深色主题下的 Folders 标签页](docs/images/folders-tab-dark.png)

## 要求

- Paseo 0.20.2 或更高版本。
- 打开编辑器需要使用桌面端或网页端 App，且 daemon 与 App 在同一台电脑上，或已作为 SSH 主机添加。支持的编辑器：VS Code、VS Code Insiders、VSCodium、Cursor、Antigravity 和 Zed。**Reveal** 使用 Finder（macOS）或系统文件管理器（Linux）。

## 安装

插件是受信任且不受沙箱限制的代码。请先审阅源码，并确认 daemon 已启用插件，然后运行：

```sh
paseo plugin add wangfh5/folder-explorer
paseo plugin ls
```

使用本地检出进行开发：

```sh
npm ci
npm run typecheck
paseo plugin add /absolute/path/to/paseo-folder-explorer
```

修改源码后运行 `paseo plugin reload folder-explorer`。

## 工作原理

- daemon 端用 Node 的文件系统 API 列目录和搜索，权限与 daemon 用户相同。搜索按广度优先进行，跳过 `node_modules` 和 `.git`，找到 100 个结果或用时两秒后停止。
- 标签页是一个注册到 Explorer 的 workspace 面板。文件在 Paseo 自带的文件面板（`paseo/file`）中打开。
- Paseo 没有向插件开放 Files 树的悬停、参考线和工具栏颜色，也没有开放所选的编辑器。插件对这些颜色使用 Paseo 默认浅色和深色主题的取值，并从 App 的本地存储读取编辑器选择和主机连接。如果 Paseo 更新改变了这些存储，插件会改用 VS Code，或隐藏 **Open in**。
- agent 回复中的文件夹链接仍按 Paseo 内置的方式处理；要在标签页中查看，请使用 `/folder`。

## 许可证

[MIT](LICENSE)。文件图标来自 [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme)（MIT），并按 Paseo 的方式降低了饱和度。Remote-SSH 链接格式参照 Paseo 桌面端（Apache-2.0）。相关声明见 [LICENSE](LICENSE)。

非官方项目：与 Paseo 无关联。
