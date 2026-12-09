import type { PluginTheme } from "@getpaseo/plugin";

// The tokens and sizes Paseo's native Files tab paints with (packages/app/src/components/
// file-explorer-pane.tsx, tree-primitives.tsx, ui/pane-content-toolbar.tsx, ui/search-field.tsx,
// ui/menu). The wangfh5/paseo fork passes the colors to plugins; official builds do not, so the
// default light and dark theme values stand in.

interface FilesTreeTokens {
  surfaceSidebar: string;
  surfaceSidebarHover: string;
  treeGuide: string;
  foregroundExtraMuted: string;
  borderAccent: string;
  borderFocus: string;
  interactionHighlight: string;
}

const LIGHT: FilesTreeTokens = {
  // Transparent lets the Explorer's own sidebar color show through.
  surfaceSidebar: "transparent",
  surfaceSidebarHover: "#e5e5e6",
  treeGuide: "rgba(26, 26, 30, 0.188)",
  foregroundExtraMuted: "#a1a1aa",
  borderAccent: "#ececf1",
  borderFocus: "#d0d0d5",
  interactionHighlight: "rgba(0, 0, 0, 0.06)",
};

const DARK: FilesTreeTokens = {
  surfaceSidebar: "transparent",
  surfaceSidebarHover: "#1f2120",
  treeGuide: "rgba(250, 250, 250, 0.109)",
  foregroundExtraMuted: "#717574",
  borderAccent: "#2F3534",
  borderFocus: "#424645",
  interactionHighlight: "rgba(255, 255, 255, 0.08)",
};

function isDark(color: string): boolean {
  const hex = /^#([0-9a-f]{6})$/i.exec(color.trim())?.[1];
  if (!hex) return false;
  const value = Number.parseInt(hex, 16);
  const luminance =
    (0.2126 * ((value >> 16) & 255) + 0.7152 * ((value >> 8) & 255) + 0.0722 * (value & 255)) /
    255;
  return luminance < 0.5;
}

export type NativeColors = PluginTheme["colors"] & FilesTreeTokens & { dark: boolean };

export function nativeColors(theme: PluginTheme): NativeColors {
  const colors = theme.colors as PluginTheme["colors"] & Partial<FilesTreeTokens>;
  const dark = isDark(colors.surface0);
  const fallback = dark ? DARK : LIGHT;
  const tokens = {} as FilesTreeTokens;
  for (const key of Object.keys(fallback) as (keyof FilesTreeTokens)[]) {
    tokens[key] = colors[key] ?? fallback[key];
  }
  return { ...colors, ...tokens, dark };
}

/** Pointer sizes, or touch sizes on phones and narrow windows. */
export function nativeSizes(compact: boolean) {
  return {
    toolbarHeight: compact ? 44 : 36,
    toolbarButton: compact ? 44 : 20,
    toolbarGlyph: compact ? 20 : 14,
    toolbarTrailing: compact ? 0 : 5,
    searchHeight: compact ? 32 : 28,
    searchPaddingVertical: compact ? 6.5 : 4.5,
    clearButton: compact ? 32 : 20,
    menuItemHeight: compact ? 44 : 28,
  };
}

export const TREE_INDENT = 16;
export const TREE_ICON = 16;
export const TREE_PADDING_LEFT = 12;
export const MENU_WIDTH = 220;
