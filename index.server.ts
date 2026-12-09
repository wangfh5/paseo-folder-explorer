import type { PluginServerContext } from "@getpaseo/plugin/server";
import { listDirectory, openLocal, search } from "./server/folders";
import { listDirectoryRpc, openLocalRpc, searchRpc } from "./shared/contracts";

export default function contribute(server: PluginServerContext) {
  server.handle(listDirectoryRpc, listDirectory);
  server.handle(openLocalRpc, openLocal);
  server.handle(searchRpc, search);
  return () => {};
}
