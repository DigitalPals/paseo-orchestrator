import assert from "node:assert/strict";
import test from "node:test";
import {
  assertAgentSelectionReady,
  buildOrchestrationSystemPrompt,
  buildOrchestrationWorkspaceOptions,
  buildOrchestratorAgentOptions,
  createSingleFlightGuard,
  DEFAULT_IMPLEMENTER_SELECTION,
  DEFAULT_ORCHESTRATOR_SELECTION,
  launchOrchestration,
  ORCHESTRATION_SYSTEM_PROMPT,
  type OrchestrationAgentSelection,
  type OrchestrationPaseoApi,
} from "./orchestration.shared";

const readyProviderSnapshot = {
  entries: [
    {
      provider: "claude",
      status: "ready" as const,
      enabled: true,
      models: [
        {
          id: "claude-fable-5",
          isSelectable: true,
          thinkingOptions: [{ id: "high" }, { id: "max" }],
        },
      ],
      modes: [{ id: "default" }, { id: "auto" }],
    },
    {
      provider: "codex",
      status: "ready" as const,
      enabled: true,
      models: [
        {
          id: "gpt-5.6-sol",
          isSelectable: true,
          thinkingOptions: [{ id: "high" }, { id: "max" }],
        },
        {
          id: "gpt-5.6-terra",
          isSelectable: true,
          thinkingOptions: [{ id: "medium" }, { id: "high" }],
        },
      ],
      modes: [{ id: "default" }, { id: "auto-review" }],
    },
  ],
};

const launchSelections = {
  intent: "chat" as const,
  orchestrator: DEFAULT_ORCHESTRATOR_SELECTION,
  implementer: DEFAULT_IMPLEMENTER_SELECTION,
};

test("builds a workspace request for an existing Paseo project", () => {
  assert.deepEqual(
    buildOrchestrationWorkspaceOptions(
      "  /home/john/Code/example  ",
      "  Implement the checkout flow  ",
      " project-1 ",
    ),
    {
      source: {
        kind: "directory",
        path: "/home/john/Code/example",
        projectId: "project-1",
      },
      firstAgentContext: {
        prompt: "Implement the checkout flow",
        attachments: [],
      },
    },
  );
  assert.throws(
    () => buildOrchestrationWorkspaceOptions("/home/john/Code/example", "  ", "project-1"),
    /Task is required/,
  );
  assert.throws(
    () => buildOrchestrationWorkspaceOptions("   ", "Implement the checkout flow", "project-1"),
    /directory is required/,
  );
  assert.throws(
    () => buildOrchestrationWorkspaceOptions(
      "/home/john/Code/example",
      "Implement the checkout flow",
      "   ",
    ),
    /registered Paseo project is required/,
  );
});

test("creates a scoped Fable 5 Max orchestrator with the initial task", () => {
  const options = buildOrchestratorAgentOptions("  Implement the checkout flow  ");
  assert.equal(options.config.provider, "claude/claude-fable-5");
  assert.equal(options.config.modeId, "auto");
  assert.equal(options.config.thinkingOptionId, "max");
  assert.deepEqual(options.config.options, { disallowedTools: ["Agent"] });
  assert.equal(options.config.systemPrompt, ORCHESTRATION_SYSTEM_PROMPT);
  assert.equal(options.prompt, "Implement the checkout flow");
  assert.equal(options.labels?.role, "orchestrator");
  assert.throws(() => buildOrchestratorAgentOptions("  "), /Task is required/);
});

test("configures a non-Claude orchestrator without Claude-only tool options", () => {
  const orchestrator: OrchestrationAgentSelection = {
    providerId: "codex",
    providerLabel: "Codex",
    modelId: "gpt-5.6-terra",
    modelLabel: "GPT-5.6-Terra",
    modeId: "auto-review",
    thinkingOptionId: "high",
    thinkingLabel: "High",
  };
  const options = buildOrchestratorAgentOptions(
    "Implement the checkout flow",
    orchestrator,
    DEFAULT_IMPLEMENTER_SELECTION,
  );

  assert.equal(options.config.provider, "codex/gpt-5.6-terra");
  assert.equal(options.config.modeId, "auto-review");
  assert.equal(options.config.thinkingOptionId, "high");
  assert.equal(options.config.options, undefined);
  assert.equal(options.title, "GPT-5.6-Terra Orchestrator");
});

test("policy materializes the selected implementation model and requires independent review", () => {
  const implementer: OrchestrationAgentSelection = {
    providerId: "codex",
    providerLabel: "Codex",
    modelId: "gpt-5.6-terra",
    modelLabel: "GPT-5.6-Terra",
    modeId: "auto-review",
    thinkingOptionId: "high",
    thinkingLabel: "High",
  };
  const prompt = buildOrchestrationSystemPrompt(implementer);

  assert.match(prompt, /codex\/gpt-5\.6-terra/);
  assert.match(prompt, /"modeId":"auto-review"/);
  assert.match(prompt, /"thinkingOptionId":"high"/);
  assert.match(prompt, /independently inspect the actual files/);
  assert.match(prompt, /Never accept the worker's summary as proof/);
  assert.match(prompt, /Do not make implementation edits yourself/);
  assert.match(prompt, /Never use provider-native subagents/);
  assert.match(prompt, /explicit execution approval/);
  assert.match(prompt, /Do not replace it with a profile or another model/);
});

test("uses the selected Chat or Plan intent to guide the opening conversation", () => {
  const chatPrompt = buildOrchestrationSystemPrompt(DEFAULT_IMPLEMENTER_SELECTION, "chat");
  const planPrompt = buildOrchestrationSystemPrompt(DEFAULT_IMPLEMENTER_SELECTION, "plan");

  assert.match(chatPrompt, /The user chose Chat/);
  assert.match(chatPrompt, /without forcing the conversation into a formal plan/);
  assert.match(chatPrompt, /In Chat, stay exploratory until the user asks to plan/);
  assert.match(planPrompt, /The user chose Plan/);
  assert.match(planPrompt, /developing a concrete plan with them/);

  const planOptions = buildOrchestratorAgentOptions(
    "Improve onboarding",
    DEFAULT_ORCHESTRATOR_SELECTION,
    DEFAULT_IMPLEMENTER_SELECTION,
    "plan",
  );
  assert.equal(planOptions.labels?.startingIntent, "plan");
});

test("preflights a selected model, mode, and reasoning level", () => {
  assert.doesNotThrow(() =>
    assertAgentSelectionReady(
      readyProviderSnapshot,
      DEFAULT_ORCHESTRATOR_SELECTION,
      "orchestrator",
    ),
  );
  assert.throws(
    () =>
      assertAgentSelectionReady(
        { entries: [] },
        DEFAULT_ORCHESTRATOR_SELECTION,
        "orchestrator",
      ),
    /Orchestrator provider Claude is not enabled/,
  );
  assert.throws(
    () =>
      assertAgentSelectionReady(
        { entries: [{ ...readyProviderSnapshot.entries[0], models: [] }] },
        DEFAULT_ORCHESTRATOR_SELECTION,
        "orchestrator",
      ),
    /Orchestrator model Fable 5 is not available/,
  );
  assert.throws(
    () =>
      assertAgentSelectionReady(
        { entries: [{ ...readyProviderSnapshot.entries[0], modes: [] }] },
        DEFAULT_ORCHESTRATOR_SELECTION,
        "orchestrator",
      ),
    /session mode auto is not available/,
  );
  assert.throws(
    () =>
      assertAgentSelectionReady(
        {
          entries: [
            {
              ...readyProviderSnapshot.entries[0],
              models: [{ id: "claude-fable-5", thinkingOptions: [{ id: "high" }] }],
            },
          ],
        },
        DEFAULT_ORCHESTRATOR_SELECTION,
        "orchestrator",
      ),
    /reasoning effort Max is not available/,
  );
});

test("preflights before creating a workspace and starts the selected orchestrator", async () => {
  const events: string[] = [];
  const paseo: OrchestrationPaseoApi = {
    providers: {
      async waitForReady(options) {
        events.push(`preflight:${options.cwd}`);
        return readyProviderSnapshot;
      },
    },
    workspaces: {
      async create(options) {
        events.push(`workspace:${options.source.kind}`);
        return {
          id: "workspace-1",
          name: "Checkout flow",
          agents: {
            async create(agentOptions) {
              events.push(`agent:${agentOptions.prompt}`);
              return { id: "agent-1" };
            },
          },
          async archive() {
            return { error: null };
          },
        };
      },
    },
  };

  const result = await launchOrchestration(paseo, {
    project: {
      name: "Storefront",
      rootPath: "/code/storefront",
      projectId: "project-1",
    },
    task: "  Implement the checkout flow  ",
    ...launchSelections,
  });

  assert.deepEqual(events, [
    "preflight:/code/storefront",
    "workspace:directory",
    "agent:Implement the checkout flow",
  ]);
  assert.deepEqual(result, {
    agentId: "agent-1",
    workspaceId: "workspace-1",
    workspaceName: "Checkout flow",
  });
});

test("does not create a workspace when provider preflight fails", async () => {
  let createCalls = 0;
  const paseo: OrchestrationPaseoApi = {
    providers: {
      async waitForReady() {
        return { entries: [] };
      },
    },
    workspaces: {
      async create() {
        createCalls += 1;
        throw new Error("should not create");
      },
    },
  };

  await assert.rejects(
    launchOrchestration(paseo, {
      project: { name: "Storefront", rootPath: "/code/storefront", projectId: "project-1" },
      task: "Implement the checkout flow",
      ...launchSelections,
    }),
    /Orchestrator provider Claude is not enabled/,
  );
  assert.equal(createCalls, 0);
});

test("preflights the delegated agent before creating a workspace", async () => {
  let createCalls = 0;
  const paseo: OrchestrationPaseoApi = {
    providers: {
      async waitForReady() {
        return { entries: [readyProviderSnapshot.entries[0]] };
      },
    },
    workspaces: {
      async create() {
        createCalls += 1;
        throw new Error("should not create");
      },
    },
  };

  await assert.rejects(
    launchOrchestration(paseo, {
      project: { name: "Storefront", rootPath: "/code/storefront", projectId: "project-1" },
      task: "Implement the checkout flow",
      ...launchSelections,
    }),
    /Implementation agent provider Codex is not enabled/,
  );
  assert.equal(createCalls, 0);
});

test("archives an empty workspace when orchestrator startup fails", async () => {
  let archiveCalls = 0;
  const paseo: OrchestrationPaseoApi = {
    providers: { async waitForReady() { return readyProviderSnapshot; } },
    workspaces: {
      async create() {
        return {
          id: "workspace-failed-agent",
          name: "Checkout flow",
          agents: { async create() { throw new Error("Provider process exited"); } },
          async archive() {
            archiveCalls += 1;
            return { error: null };
          },
        };
      },
    },
  };

  await assert.rejects(
    launchOrchestration(paseo, {
      project: { name: "Storefront", rootPath: "/code/storefront", projectId: "project-1" },
      task: "Implement the checkout flow",
      ...launchSelections,
    }),
    /empty workspace was archived automatically.*Provider process exited/,
  );
  assert.equal(archiveCalls, 1);
});

test("reports the workspace id when automatic cleanup also fails", async () => {
  const paseo: OrchestrationPaseoApi = {
    providers: { async waitForReady() { return readyProviderSnapshot; } },
    workspaces: {
      async create() {
        return {
          id: "workspace-needs-cleanup",
          name: null,
          agents: { async create() { throw new Error("Provider process exited"); } },
          async archive() {
            return { error: "Archive was denied" };
          },
        };
      },
    },
  };

  await assert.rejects(
    launchOrchestration(paseo, {
      project: { name: "Storefront", rootPath: "/code/storefront", projectId: "project-1" },
      task: "Implement the checkout flow",
      ...launchSelections,
    }),
    /workspace-needs-cleanup.*Automatic cleanup also failed: Archive was denied.*Archive it manually/,
  );
});

test("single-flight guard ignores duplicate launches until the first settles", async () => {
  const guard = createSingleFlightGuard();
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  let calls = 0;

  const first = guard.run(async () => {
    calls += 1;
    await pending;
    return "first";
  });
  const duplicate = guard.run(async () => {
    calls += 1;
    return "duplicate";
  });

  assert.equal(guard.active, true);
  assert.equal(await duplicate, undefined);
  assert.equal(calls, 1);
  release();
  assert.equal(await first, "first");
  assert.equal(guard.active, false);
  assert.equal(await guard.run(async () => "next"), "next");
});
