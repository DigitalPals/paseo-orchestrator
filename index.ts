import type { PluginContext } from "@getpaseo/plugin";
import { listOrchestrationCatalog } from "./catalog.server";
import { listOrchestrationCatalogRpc } from "./catalog.shared";
import { OrchestrationSurface } from "./main.client";
import { listProjects } from "./projects.server";
import { listProjectsRpc } from "./projects.shared";

export default function contribute(plugin: PluginContext) {
  plugin.handle(listOrchestrationCatalogRpc, listOrchestrationCatalog);
  plugin.handle(listProjectsRpc, listProjects);
  plugin.addSurface("orchestration", OrchestrationSurface);
  plugin.addSidebarItem({
    id: "orchestration",
    title: "Paseo Orchestrator",
    icon: "Workflow",
    surface: "orchestration",
  });

  return () => {};
}
