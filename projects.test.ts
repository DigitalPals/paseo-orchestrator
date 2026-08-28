import assert from "node:assert/strict";
import test from "node:test";
import type { PaseoWorkspace } from "@getpaseo/client";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import {
  listProjects,
  loadProjectsFromPaseoCli,
  projectOptionsFromCliCatalog,
  projectOptionsFromWorkspaces,
} from "./projects.server";
import { projectQueryKey } from "./projects.logic";

test("deduplicates and sorts project options from active workspaces", () => {
  const workspaces = [
    {
      projectId: "project-b",
      projectDisplayName: "Zulu",
      projectRootPath: "/code/zulu",
      projectKind: "git",
    },
    {
      projectId: "project-a",
      projectDisplayName: "Alpha",
      projectRootPath: "/code/alpha",
      projectKind: "directory",
    },
    {
      projectId: "project-b",
      projectDisplayName: "Zulu",
      projectRootPath: "/code/zulu",
      projectKind: "git",
    },
  ] as PaseoWorkspace[];

  assert.deepEqual(projectOptionsFromWorkspaces(workspaces), [
    { id: "project-a", name: "Alpha", rootPath: "/code/alpha", kind: "directory" },
    { id: "project-b", name: "Zulu", rootPath: "/code/zulu", kind: "git" },
  ]);
});

test("keys the project cache by Paseo host", () => {
  assert.deepEqual(projectQueryKey("host-a"), [
    "paseo-orchestrator",
    "projects",
    "registered-catalog-v2",
    "host-a",
  ]);
  assert.notDeepEqual(projectQueryKey("host-a"), projectQueryKey("host-b"));
});

test("normalizes, deduplicates, and sorts the CLI project catalog", () => {
  assert.deepEqual(
    projectOptionsFromCliCatalog([
      { projectId: "project-z", name: "Zulu", path: "/code/zulu", kind: "git" },
      {
        projectId: "project-a",
        name: "",
        path: "/code/alpha",
        kind: "directory",
      },
      { projectId: "project-z", name: "Zulu", path: "/code/zulu", kind: "git" },
    ]),
    [
      { id: "project-a", name: "/code/alpha", rootPath: "/code/alpha", kind: "directory" },
      { id: "project-z", name: "Zulu", rootPath: "/code/zulu", kind: "git" },
    ],
  );
});

test("loads registered projects from the current daemon through the Paseo CLI", async () => {
  const env = {
    PASEO_LISTEN: "127.0.0.1:6768",
    PASEO_PASSWORD: "not-forwarded-in-arguments",
  };
  const projects = await loadProjectsFromPaseoCli(
    env,
    async (command, args, options) => {
      assert.equal(command, "paseo");
      assert.deepEqual(args, [
        "project",
        "ls",
        "--host",
        "127.0.0.1:6768",
        "--json",
      ]);
      assert.equal(options.env.PASEO_PASSWORD, "not-forwarded-in-arguments");
      assert.equal(args.includes("not-forwarded-in-arguments"), false);
      return JSON.stringify([
        {
          projectId: "project-a",
          name: "Alpha",
          path: "/code/alpha",
          kind: "git",
        },
      ]);
    },
  );

  assert.deepEqual(projects, [
    { id: "project-a", name: "Alpha", rootPath: "/code/alpha", kind: "git" },
  ]);
});

test("uses the native full project catalog when the host exposes it", async () => {
  let workspaceListCalls = 0;
  const context = {
    paseo: {
      projects: {
        async list() {
          return {
            projects: [
              {
                projectId: "project-z",
                projectDisplayName: "Zulu",
                projectRootPath: "/code/zulu",
                projectKind: "git",
              },
              {
                projectId: "project-a",
                projectDisplayName: "Alpha",
                projectRootPath: "/code/alpha",
                projectKind: "directory",
              },
            ],
          };
        },
      },
      workspaces: {
        async list() {
          workspaceListCalls += 1;
          throw new Error("workspace fallback should not run");
        },
      },
    },
  } as unknown as PluginHandlerContext;

  const result = await listProjects({}, context);
  assert.equal(result.completeCatalog, true);
  assert.deepEqual(result.projects, [
    { id: "project-a", name: "Alpha", rootPath: "/code/alpha", kind: "directory" },
    { id: "project-z", name: "Zulu", rootPath: "/code/zulu", kind: "git" },
  ]);
  assert.equal(workspaceListCalls, 0);
});

test("uses the CLI catalog before falling back to active workspaces", async () => {
  let workspaceListCalls = 0;
  const context = {
    paseo: {
      workspaces: {
        async list() {
          workspaceListCalls += 1;
          throw new Error("workspace fallback should not run");
        },
      },
    },
  } as unknown as PluginHandlerContext;

  const result = await listProjects({}, context, {
    async loadCliProjects() {
      return [
        { id: "project-a", name: "Alpha", rootPath: "/code/alpha", kind: "git" },
        { id: "project-z", name: "Zulu", rootPath: "/code/zulu", kind: "git" },
      ];
    },
  });

  assert.equal(result.completeCatalog, true);
  assert.equal(result.projects.length, 2);
  assert.equal(workspaceListCalls, 0);
});

test("falls back to every page of active workspaces when native project listing fails", async () => {
  const requestedCursors: Array<string | undefined> = [];
  const context = {
    paseo: {
      projects: {
        async list() {
          throw new Error("Unsupported request");
        },
      },
      workspaces: {
        async list(options: { page: { cursor?: string } }) {
          requestedCursors.push(options.page.cursor);
          if (!options.page.cursor) {
            return {
              entries: [
                {
                  projectId: "project-b",
                  projectDisplayName: "Beta",
                  projectRootPath: "/code/beta",
                  projectKind: "git",
                },
              ],
              pageInfo: { nextCursor: "page-2" },
            };
          }
          return {
            entries: [
              {
                projectId: "project-a",
                projectDisplayName: "Alpha",
                projectRootPath: "/code/alpha",
                projectKind: "directory",
              },
            ],
            pageInfo: { nextCursor: null },
          };
        },
      },
    },
  } as unknown as PluginHandlerContext;

  const result = await listProjects({}, context, {
    async loadCliProjects() {
      return null;
    },
  });
  assert.equal(result.completeCatalog, false);
  assert.deepEqual(requestedCursors, [undefined, "page-2"]);
  assert.deepEqual(result.projects, [
    { id: "project-a", name: "Alpha", rootPath: "/code/alpha", kind: "directory" },
    { id: "project-b", name: "Beta", rootPath: "/code/beta", kind: "git" },
  ]);
});
