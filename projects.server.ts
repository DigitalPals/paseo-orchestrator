import type { PaseoWorkspace } from "@getpaseo/client";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { z } from "zod";
import type { ProjectOption } from "./projects.shared";

const execFileAsync = promisify(execFile);

const CliProjectCatalogSchema = z.array(
  z.object({
    projectId: z.string().min(1),
    name: z.string(),
    path: z.string().min(1),
    kind: z.enum(["git", "directory", "non_git"]),
  }),
);

interface NativeProject {
  projectId: string;
  projectDisplayName: string;
  projectRootPath: string;
  projectKind: "git" | "directory" | "non_git";
}

type ProjectCapableApi = PluginHandlerContext["paseo"] & {
  projects?: {
    list(): Promise<{ projects: NativeProject[] }>;
  };
}

interface ProjectCatalogCommandOptions {
  env: NodeJS.ProcessEnv;
  timeoutMs: number;
}

export type ProjectCatalogCommandRunner = (
  command: string,
  args: readonly string[],
  options: ProjectCatalogCommandOptions,
) => Promise<string>;

export interface ProjectCatalogDependencies {
  loadCliProjects(): Promise<ProjectOption[] | null>;
}

const defaultProjectCatalogDependencies: ProjectCatalogDependencies = {
  loadCliProjects: () => loadProjectsFromPaseoCli(),
};

export function projectOptionsFromWorkspaces(workspaces: PaseoWorkspace[]): ProjectOption[] {
  const projects = new Map<string, ProjectOption>();
  for (const workspace of workspaces) {
    if (!workspace.projectId || !workspace.projectRootPath) continue;
    projects.set(workspace.projectId, {
      id: workspace.projectId,
      name: workspace.projectDisplayName || workspace.projectRootPath,
      rootPath: workspace.projectRootPath,
      kind: workspace.projectKind,
    });
  }
  return [...projects.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function projectOptionsFromCliCatalog(input: unknown): ProjectOption[] {
  const projects = new Map<string, ProjectOption>();
  for (const project of CliProjectCatalogSchema.parse(input)) {
    projects.set(project.projectId, {
      id: project.projectId,
      name: project.name.trim() || project.path,
      rootPath: project.path,
      kind: project.kind,
    });
  }
  return [...projects.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export async function loadProjectsFromPaseoCli(
  env: NodeJS.ProcessEnv = process.env,
  runCommand: ProjectCatalogCommandRunner = runProjectCatalogCommand,
): Promise<ProjectOption[] | null> {
  const listen = env.PASEO_LISTEN?.trim();
  if (!listen) return null;

  const command = env.PASEO_CLI_PATH?.trim() || "paseo";
  const stdout = await runCommand(
    command,
    ["project", "ls", "--host", listen, "--json"],
    { env, timeoutMs: 10_000 },
  );
  return projectOptionsFromCliCatalog(JSON.parse(stdout) as unknown);
}

export async function listProjects(
  _input: Record<string, never>,
  context: PluginHandlerContext,
  dependencies: ProjectCatalogDependencies = defaultProjectCatalogDependencies,
): Promise<{ projects: ProjectOption[]; completeCatalog: boolean }> {
  const nativeProjects = (context.paseo as ProjectCapableApi).projects;
  if (typeof nativeProjects?.list === "function") {
    try {
      const result = (await nativeProjects.list()) as { projects: NativeProject[] };
      const projects: ProjectOption[] = result.projects.map((project: NativeProject) => ({
        id: project.projectId,
        name: project.projectDisplayName,
        rootPath: project.projectRootPath,
        kind: project.projectKind,
      }));
      return {
        projects: projects.sort((a: ProjectOption, b: ProjectOption) =>
          a.name.localeCompare(b.name),
        ),
        completeCatalog: true,
      };
    } catch {
      // A host can advertise a newer SDK surface while an older daemon rejects
      // the request. The daemon-local CLI remains a full-catalog compatibility path.
    }
  }

  try {
    const projects = await dependencies.loadCliProjects();
    if (projects) return { projects, completeCatalog: true };
  } catch (error) {
    console.warn(
      `[orchestration.projects] Full project catalog unavailable; using workspace metadata: ${errorMessage(error)}`,
    );
  }

  const all: PaseoWorkspace[] = [];
  let cursor: string | undefined;
  do {
    const result = await context.paseo.workspaces.list({
      page: { limit: 200, ...(cursor ? { cursor } : {}) },
    });
    all.push(...result.entries);
    cursor = result.pageInfo.nextCursor ?? undefined;
  } while (cursor);

  return { projects: projectOptionsFromWorkspaces(all), completeCatalog: false };
}

async function runProjectCatalogCommand(
  command: string,
  args: readonly string[],
  options: ProjectCatalogCommandOptions,
): Promise<string> {
  const result = await execFileAsync(command, [...args], {
    encoding: "utf8",
    env: options.env,
    maxBuffer: 4 * 1024 * 1024,
    timeout: options.timeoutMs,
    windowsHide: true,
  });
  return String(result.stdout);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
