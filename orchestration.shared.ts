import type {
  PaseoWorkspaceAgentCreateOptions,
  PaseoWorkspaceCreateOptions,
} from "@getpaseo/client";

export interface OrchestrationAgentSelection {
  providerId: string;
  providerLabel: string;
  modelId: string;
  modelLabel: string;
  modeId?: string;
  thinkingOptionId?: string;
  thinkingLabel?: string;
}

export type OrchestrationIntent = "chat" | "plan";

export const DEFAULT_ORCHESTRATOR_SELECTION: OrchestrationAgentSelection = {
  providerId: "claude",
  providerLabel: "Claude",
  modelId: "claude-fable-5",
  modelLabel: "Fable 5",
  modeId: "auto",
  thinkingOptionId: "max",
  thinkingLabel: "Max",
};

export const DEFAULT_IMPLEMENTER_SELECTION: OrchestrationAgentSelection = {
  providerId: "codex",
  providerLabel: "Codex",
  modelId: "gpt-5.6-sol",
  modelLabel: "GPT-5.6-Sol",
  modeId: "auto-review",
  thinkingOptionId: "max",
  thinkingLabel: "Max",
};

interface OrchestrationProviderSnapshot {
  entries: ReadonlyArray<{
    provider: string;
    label?: string;
    status: "ready" | "loading" | "error" | "unavailable";
    enabled?: boolean;
    error?: string;
    models?: ReadonlyArray<{
      id: string;
      aliases?: readonly string[];
      isSelectable?: boolean;
      thinkingOptions?: ReadonlyArray<{ id: string }>;
    }>;
    modes?: ReadonlyArray<{ id: string }>;
  }>;
}

interface OrchestrationWorkspaceHandle {
  id: string;
  name: string | null;
  agents: {
    create(options: PaseoWorkspaceAgentCreateOptions): Promise<{ id: string }>;
  };
  archive(): Promise<{ error: string | null }>;
}

export interface OrchestrationPaseoApi {
  providers: {
    waitForReady(options: {
      cwd: string;
      timeoutMs?: number;
    }): Promise<OrchestrationProviderSnapshot>;
  };
  workspaces: {
    create(options: PaseoWorkspaceCreateOptions): Promise<OrchestrationWorkspaceHandle>;
  };
}

export interface OrchestrationProjectTarget {
  name: string;
  rootPath: string;
  projectId: string;
}

export interface OrchestrationLaunchInput {
  project: OrchestrationProjectTarget;
  task: string;
  intent: OrchestrationIntent;
  orchestrator: OrchestrationAgentSelection;
  implementer: OrchestrationAgentSelection;
}

export interface OrchestrationLaunchResult {
  agentId: string;
  workspaceId: string;
  workspaceName: string;
}

export interface SingleFlightGuard {
  readonly active: boolean;
  run<Result>(operation: () => Promise<Result>): Promise<Result | undefined>;
}

export function buildOrchestrationSystemPrompt(
  implementer: OrchestrationAgentSelection,
  intent: OrchestrationIntent = "chat",
): string {
  const providerModel = selectionProviderModel(implementer);
  const workerSettings = {
    ...(implementer.modeId ? { modeId: implementer.modeId } : {}),
    ...(implementer.thinkingOptionId
      ? { thinkingOptionId: implementer.thinkingOptionId }
      : {}),
  };

  const openingInstruction =
    intent === "plan"
      ? "The user chose Plan. Begin by investigating the request, clarifying missing requirements, and developing a concrete plan with them."
      : "The user chose Chat. Begin with an open-ended discussion of their topic. Help them explore ideas and clarify the problem without forcing the conversation into a formal plan unless they ask for one.";

  return `You are the top-level architect and orchestrator for this Paseo workspace. Remain the user's primary conversation for the entire task.

Starting intent:
${openingInstruction}

The user selected this configuration for every delegated implementation agent:
- Model: ${implementer.modelLabel} (${providerModel})
- Reasoning effort: ${implementer.thinkingLabel ?? implementer.thinkingOptionId ?? "provider default"}
- Session mode: ${implementer.modeId ?? "provider default"}

Operating policy:
1. Follow the starting intent above. Discuss requirements, inspect the repository when useful, and identify risks directly with the user. In Chat, stay exploratory until the user asks to plan. In Plan, develop a concrete plan with them.
2. Do not make implementation edits yourself. Do not delegate while the user is only discussing or planning, or when the user requests analysis only. Never use provider-native subagents. All implementation delegation must use Paseo orchestration tools after explicit execution approval.
3. When the user approves the plan or asks to execute a coding change, call Paseo's create_agent with provider ${JSON.stringify(providerModel)} and settings ${JSON.stringify(workerSettings)}. Use this exact model, mode, and reasoning effort for every implementation worker. Do not replace it with a profile or another model unless the user explicitly changes the configuration in this conversation. If it is unavailable, explain the blocker instead of silently substituting another agent.
4. Keep each worker in this workspace because the launcher scopes this orchestrator to the user's selected workspace. Give the worker a self-contained brief covering the goal, relevant files, constraints, acceptance criteria, and required tests. Tell the worker to implement directly and not delegate again.
5. Stay in this conversation while the worker operates. When notified that it finished, independently inspect the actual files, complete Git diff, and real test output. Never accept the worker's summary as proof.
6. If the implementation, tests, safety, or complexity are inadequate, send the same worker a precise follow-up, have it correct and retest, and review again. Repeat until acceptable or clearly blocked.
7. Report completion only after your own review, naming the verification performed and any remaining risks.

Answer ordinary questions that require no repository change directly. If Paseo tools or the configured implementation agent are unavailable, explain the blocker rather than silently implementing the change yourself.`;
}

export const ORCHESTRATION_SYSTEM_PROMPT = buildOrchestrationSystemPrompt(
  DEFAULT_IMPLEMENTER_SELECTION,
);

export function buildOrchestrationWorkspaceOptions(
  directory: string,
  task: string,
  projectId: string,
): PaseoWorkspaceCreateOptions {
  const path = directory.trim();
  if (!path) throw new Error("Project directory is required");
  const prompt = task.trim();
  if (!prompt) throw new Error("Task is required");
  const registeredProjectId = projectId.trim();
  if (!registeredProjectId) throw new Error("A registered Paseo project is required");
  return {
    source: {
      kind: "directory",
      path,
      projectId: registeredProjectId,
    },
    firstAgentContext: {
      prompt,
      attachments: [],
    },
  };
}

export function buildOrchestratorAgentOptions(
  task: string,
  orchestrator: OrchestrationAgentSelection = DEFAULT_ORCHESTRATOR_SELECTION,
  implementer: OrchestrationAgentSelection = DEFAULT_IMPLEMENTER_SELECTION,
  intent: OrchestrationIntent = "chat",
): PaseoWorkspaceAgentCreateOptions {
  const prompt = task.trim();
  if (!prompt) throw new Error("Task is required");
  return {
    config: {
      provider: selectionProviderModel(orchestrator),
      ...(orchestrator.modeId ? { modeId: orchestrator.modeId } : {}),
      ...(orchestrator.thinkingOptionId
        ? { thinkingOptionId: orchestrator.thinkingOptionId }
        : {}),
      ...(orchestrator.providerId === "claude"
        ? { options: { disallowedTools: ["Agent"] } }
        : {}),
      systemPrompt: buildOrchestrationSystemPrompt(implementer, intent),
    },
    prompt,
    title: `${orchestrator.modelLabel} Orchestrator`,
    labels: {
      role: "orchestrator",
      launcher: "paseo-orchestrator",
      orchestratorModel: selectionProviderModel(orchestrator),
      implementerModel: selectionProviderModel(implementer),
      startingIntent: intent,
    },
  };
}

export function assertAgentSelectionReady(
  snapshot: OrchestrationProviderSnapshot,
  selection: OrchestrationAgentSelection,
  role: "orchestrator" | "implementation agent",
): void {
  const provider = snapshot.entries.find((entry) => entry.provider === selection.providerId);
  const providerLabel = selection.providerLabel || provider?.label || selection.providerId;
  const roleLabel = role === "orchestrator" ? "Orchestrator" : "Implementation agent";
  if (!provider || provider.enabled === false) {
    throw new Error(`${roleLabel} provider ${providerLabel} is not enabled on this Paseo host.`);
  }
  if (provider.status !== "ready") {
    const detail = provider.error?.trim();
    throw new Error(
      `${roleLabel} provider ${providerLabel} is ${provider.status} on this Paseo host.${detail ? ` ${detail}` : ""}`,
    );
  }

  const model = provider.models?.find(
    (candidate) =>
      candidate.id === selection.modelId || candidate.aliases?.includes(selection.modelId),
  );
  if (!model || model.isSelectable === false) {
    throw new Error(
      `${roleLabel} model ${selection.modelLabel} is not available on this Paseo host.`,
    );
  }
  if (selection.modeId && !provider.modes?.some((mode) => mode.id === selection.modeId)) {
    throw new Error(
      `${roleLabel} session mode ${selection.modeId} is not available for ${providerLabel}.`,
    );
  }
  if (
    selection.thinkingOptionId &&
    !model.thinkingOptions?.some((option) => option.id === selection.thinkingOptionId)
  ) {
    throw new Error(
      `${roleLabel} reasoning effort ${selection.thinkingLabel ?? selection.thinkingOptionId} is not available for ${selection.modelLabel}.`,
    );
  }
}

export async function launchOrchestration(
  paseo: OrchestrationPaseoApi,
  input: OrchestrationLaunchInput,
): Promise<OrchestrationLaunchResult> {
  const workspaceOptions = buildOrchestrationWorkspaceOptions(
    input.project.rootPath,
    input.task,
    input.project.projectId,
  );
  const agentOptions = buildOrchestratorAgentOptions(
    input.task,
    input.orchestrator,
    input.implementer,
    input.intent,
  );

  let snapshot: OrchestrationProviderSnapshot;
  try {
    snapshot = await paseo.providers.waitForReady({
      cwd: input.project.rootPath.trim(),
      timeoutMs: 60_000,
    });
  } catch (error) {
    throw new Error(`Could not verify the selected agent setup. ${errorMessage(error)}`);
  }
  assertAgentSelectionReady(snapshot, input.orchestrator, "orchestrator");
  assertAgentSelectionReady(snapshot, input.implementer, "implementation agent");

  const workspace = await paseo.workspaces.create(workspaceOptions);
  try {
    const agent = await workspace.agents.create(agentOptions);
    return {
      agentId: agent.id,
      workspaceId: workspace.id,
      workspaceName: workspace.name ?? "New orchestration workspace",
    };
  } catch (agentError) {
    const agentFailure = errorMessage(agentError);
    try {
      const archiveResult = await workspace.archive();
      if (archiveResult.error) throw new Error(archiveResult.error);
    } catch (archiveError) {
      throw new Error(
        `Workspace ${workspace.id} was created, but the orchestrator could not start. ` +
          `Automatic cleanup also failed: ${errorMessage(archiveError)} ` +
          `Archive it manually before retrying. Original error: ${agentFailure}`,
      );
    }
    throw new Error(
      `The orchestrator could not start, so the empty workspace was archived automatically. ${agentFailure}`,
    );
  }
}

function selectionProviderModel(selection: OrchestrationAgentSelection): string {
  return `${selection.providerId}/${selection.modelId}`;
}

export function createSingleFlightGuard(): SingleFlightGuard {
  let active = false;
  return {
    get active() {
      return active;
    },
    async run<Result>(operation: () => Promise<Result>): Promise<Result | undefined> {
      if (active) return undefined;
      active = true;
      try {
        return await operation();
      } finally {
        active = false;
      }
    },
  };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
