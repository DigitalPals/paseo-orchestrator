import type { OrchestrationModelOption } from "./catalog.shared";

export const DEFAULT_ORCHESTRATOR_MODEL = {
  providerId: "claude",
  modelId: "claude-fable-5",
} as const;

export const DEFAULT_IMPLEMENTER_MODEL = {
  providerId: "codex",
  modelId: "gpt-5.6-sol",
} as const;

export function modelOptionKey(
  model: Pick<OrchestrationModelOption, "providerId" | "modelId">,
): string {
  return `${model.providerId}/${model.modelId}`;
}

export function findModelOption(
  models: readonly OrchestrationModelOption[],
  key: string | null,
): OrchestrationModelOption | null {
  if (!key) return null;
  return models.find((model) => modelOptionKey(model) === key) ?? null;
}

export function selectDefaultModel(
  models: readonly OrchestrationModelOption[],
  preferred: { providerId: string; modelId: string },
): OrchestrationModelOption | null {
  return (
    models.find(
      (model) =>
        model.providerId === preferred.providerId && model.modelId === preferred.modelId,
    ) ??
    models.find((model) => model.providerId === preferred.providerId) ??
    models[0] ??
    null
  );
}

export function selectReasoningOption(
  model: OrchestrationModelOption | null,
  currentId: string | null,
  preferredId = "max",
): string | null {
  if (!model || model.thinkingOptions.length === 0) return null;
  if (currentId && model.thinkingOptions.some((option) => option.id === currentId)) {
    return currentId;
  }
  if (model.thinkingOptions.some((option) => option.id === preferredId)) return preferredId;
  if (
    model.defaultThinkingOptionId &&
    model.thinkingOptions.some((option) => option.id === model.defaultThinkingOptionId)
  ) {
    return model.defaultThinkingOptionId;
  }
  return model.thinkingOptions[0]?.id ?? null;
}
