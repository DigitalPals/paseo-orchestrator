import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import type { OrchestrationModelOption } from "./catalog.shared";

interface ProviderCatalogSnapshot {
  entries: ReadonlyArray<{
    provider: string;
    label?: string;
    status: "ready" | "loading" | "error" | "unavailable";
    enabled?: boolean;
    defaultModeId?: string | null;
    modes?: ReadonlyArray<{ id: string }>;
    models?: ReadonlyArray<{
      id: string;
      label?: string;
      description?: string;
      isSelectable?: boolean;
      thinkingOptions?: ReadonlyArray<{
        id: string;
        label?: string;
        description?: string;
      }>;
      defaultThinkingOptionId?: string;
    }>;
  }>;
}

type ProviderCatalogApi = PluginHandlerContext["paseo"] & {
  providers: {
    waitForReady(options?: { timeoutMs?: number }): Promise<ProviderCatalogSnapshot>;
  };
};

export function modelOptionsFromSnapshot(
  snapshot: ProviderCatalogSnapshot,
): OrchestrationModelOption[] {
  return snapshot.entries.flatMap((provider) => {
    if (provider.enabled === false || provider.status !== "ready") return [];
    const modeId =
      provider.defaultModeId ?? provider.modes?.find((mode) => mode.id.length > 0)?.id ?? null;

    return (provider.models ?? [])
      .filter((model) => model.isSelectable !== false)
      .map((model) => ({
        providerId: provider.provider,
        providerLabel: provider.label?.trim() || titleCase(provider.provider),
        modelId: model.id,
        modelLabel: model.label?.trim() || model.id,
        description: model.description?.trim() || null,
        modeId,
        thinkingOptions: (model.thinkingOptions ?? []).map((option) => ({
          id: option.id,
          label: reasoningLabel(option.id, option.label),
          description: option.description?.trim() || null,
        })),
        defaultThinkingOptionId: model.defaultThinkingOptionId ?? null,
      }));
  });
}

export async function listOrchestrationCatalog(
  _input: Record<string, never>,
  context: PluginHandlerContext,
): Promise<{ models: OrchestrationModelOption[] }> {
  const paseo = context.paseo as ProviderCatalogApi;
  const snapshot = await paseo.providers.waitForReady({ timeoutMs: 60_000 });
  return { models: modelOptionsFromSnapshot(snapshot) };
}

function titleCase(value: string): string {
  return value
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (character) => character.toLocaleUpperCase());
}

function reasoningLabel(id: string, label?: string): string {
  const explicit = label?.trim();
  if (explicit && explicit.toLocaleLowerCase() !== id.toLocaleLowerCase()) return explicit;
  if (id.toLocaleLowerCase() === "xhigh") return "Extra high";
  return titleCase(id);
}
