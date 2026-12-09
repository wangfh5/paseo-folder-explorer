# Paseo Folder Explorer

[English](README.md)

在 workspace 的 Explorer 中打开你电脑上的任意文件夹。插件新增一个 **Folders** 标签页，界面与 Paseo 内置的 Files 标签页一模一样。

Paseo 的 Files 标签页只显示当前 workspace。Folder Explorer 为其余的一切再加一棵文件树：数据集、共享盘、相邻仓库、你的笔记。它与 Files、Changes 并列，你始终留在正在工作的 workspace 里。

## 亮点

### 原生 UI

Folders 标签页使用与内置 Files 标签页相同的 material 文件图标、行高、缩进参考线、悬停和选中颜色、排序控件、搜索框和右键菜单，浅色深色主题都一致。把两者并排放在一起，唯一的区别只有面包屑和导航按钮。

![内置 Files 标签页与 Folders 标签页并排显示同一个文件夹](docs/images/native-ui.zh-CN.webp)

### 随处 Open in IDE

每一行文件夹、每一段面包屑，以及工具栏上"当前文件夹"的按钮，都能用你在 Paseo **Open in** 菜单中选定的编辑器打开。daemon 运行在你的电脑上时，编辑器直接在本机启动；Paseo 通过 SSH 连接主机时，文件夹经编辑器的 Remote-SSH 链接打开，与 Paseo 自带的 Open in 一致。支持 VS Code、VS Code Insiders、VSCodium、Cursor、Antigravity 和 Zed，**Reveal in Finder**（或系统文件管理器）也只需一次点击。

![从文件夹右键菜单、面包屑右键菜单和工具栏 Open in VS Code](docs/images/open-in-ide.zh-CN.webp)

### 面包屑导航

面包屑显示你当前所在的位置。点击任意一段即可跳到该层级，右键可使用与文件行相同的文件夹操作。路径较长时可以滚动，并始终显示当前文件夹。

![浅色和深色主题下较深路径的面包屑](docs/images/breadcrumbs.zh-CN.webp)

### 在任意 workspace 中打开任意文件夹

只要 daemon 用户能读取，就能浏览，无需新建或切换 workspace：

- 在搜索框中输入以 `/` 或 `~` 开头的路径，按回车。
- 在输入框中运行 `/folder <路径>`，或在命令中心选择 **Open Folders tab**。
- 用上一级按钮或面包屑向上，回到 workspace 文件夹，或打开最近访问的文件夹。
- 右键文件夹，选择 **Set as root**。

文件在 Paseo 自带的文件查看器中打开，就在你的 agent 旁边。

![在 analysis-app workspace 中浏览 /tmp/datasets/survey-2025，并在搜索框中输入路径](docs/images/any-folder.zh-CN.webp)

## 更多

- **搜索**：按名称查找当前文件夹下的文件和文件夹；查询中含 `/` 时按相对路径查找。
- **排序**：通过 **Name** 控件按名称、修改时间或大小排序，文件夹始终在前。
- 每个文件夹和文件都可以 **Copy path** 和 **Copy relative path**。
- **只读**：插件不会新建、重命名、移动或删除文件。
- 支持桌面端、网页端和移动端 App。在手机和窄窗口中，导航按钮收进一个 **…** 菜单，右键菜单以底部面板的形式打开。

## 要求

- Paseo 0.20.2 或更高版本。
- 打开编辑器需要桌面端或网页端 App，且 daemon 与 App 在同一台电脑上，或已作为 SSH 主机添加。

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

- daemon 端用 Node 的文件系统 API 列目录和搜索，权限与 daemon 用户相同。搜索按广度优先进行，跳过 `node_modules` 和 `.git`，不读取 `.gitignore`，找到 100 个结果或用时两秒后停止。
- 标签页是一个注册到 Explorer 的 workspace 面板。文件在 Paseo 的文件面板（`paseo/file`）中打开。
- Paseo 没有向插件开放 Files 树的悬停、参考线和工具栏颜色，也没有开放所选的编辑器。插件对这些颜色使用 Paseo 默认浅色和深色主题的取值，因此使用自定义主题时这几处可能略有差别。插件从 App 的本地存储读取编辑器选择和主机连接；如果 Paseo 更新改变了这些存储，插件会改用 VS Code，或隐藏 **Open in**。
- agent 回复中的文件夹链接仍按 Paseo 内置的方式处理。要在标签页中查看，请使用 `/folder`。

## 许可证

[MIT](LICENSE)。文件图标来自 [Material Icon Theme](https://github.com/material-extensions/vscode-material-icon-theme)（MIT），并按 Paseo 的方式降低了饱和度。插件图标使用 [Lucide](https://lucide.dev) 的 folder-tree（ISC）。Remote-SSH 链接格式和样式取值参照 Paseo（Apache-2.0）。相关声明见 [LICENSE](LICENSE)。

非官方项目：与 Paseo 无关联。
