import { Platform } from "react-native";

// This plugin typechecks without the DOM library. Declare only what this module uses.
declare const localStorage: { getItem(key: string): string | null } | undefined;

/** Reads a value the Paseo app stored for itself. Web and desktop only; null elsewhere. */
export function readAppStorage(key: string): string | null {
  if (Platform.OS !== "web" || typeof localStorage === "undefined") return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
