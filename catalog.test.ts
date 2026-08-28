import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_IMPLEMENTER_MODEL,
  DEFAULT_ORCHESTRATOR_MODEL,
  findModelOption,
  modelOptionKey,
  selectDefaultModel,
  selectReasoningOption,
} from "./catalog.logic";
import { modelOptionsFromSnapshot } from "./catalog.server";
import type { OrchestrationModelOption } from "./catalog.shared";

const models: OrchestrationModelOption[] = [
  {
    providerId: "claude",
    providerLabel: "Claude",
    modelId: "claude-fable-5",
    modelLabel: "Fable 5",
    description: "Planner",
    modeId: "auto",
    thinkingOptions: [
      { id: "high", label: "High", description: null },
      { id: "max", label: "Max", description: null },
    ],
    defaultThinkingOptionId: "high",
  },
  {
    providerId: "codex",
    providerLabel: "Codex",
    modelId: "gpt-5.6-sol",
    modelLabel: "GPT-5.6-Sol",
    description: "Implementer",
    modeId: "auto-review",
    thinkingOptions: [
      { id: "medium", label: "Medium", description: null },
      { id: "max", label: "Max", description: null },
    ],
    defaultThinkingOptionId: "medium",
  },
];

test("keys and resolves provider model options", () => {
  assert.equal(modelOptionKey(models[0]), "claude/claude-fable-5");
  assert.equal(findModelOption(models, "codex/gpt-5.6-sol"), models[1]);
  assert.equal(findModelOption(models, "missing/model"), null);
});

test("selects current defaults with provider and catalog fallbacks", () => {
  assert.equal(selectDefaultModel(models, DEFAULT_ORCHESTRATOR_MODEL), models[0]);
  assert.equal(selectDefaultModel(models, DEFAULT_IMPLEMENTER_MODEL), models[1]);
  assert.equal(
    selectDefaultModel(models, { providerId: "codex", modelId: "missing" }),
    models[1],
  );
  assert.equal(
    selectDefaultModel(models, { providerId: "missing", modelId: "missing" }),
    models[0],
  );
});

test("preserves compatible effort and otherwise prefers max then the model default", () => {
  assert.equal(selectReasoningOption(models[0], "high"), "high");
  assert.equal(selectReasoningOption(models[0], "missing"), "max");
  assert.equal(
    selectReasoningOption(
      {
        ...models[0],
        thinkingOptions: [{ id: "high", label: "High", description: null }],
      },
      null,
    ),
    "high",
  );
  assert.equal(
    selectReasoningOption({ ...models[0], thinkingOptions: [] }, "max"),
    null,
  );
});

test("flattens only ready, enabled, selectable provider models", () => {
  const result = modelOptionsFromSnapshot({
    entries: [
      {
        provider: "claude",
        label: "Claude",
        status: "ready",
        enabled: true,
        defaultModeId: "auto",
        models: [
          {
            id: "claude-fable-5",
            label: "Fable 5",
            description: "Most powerful",
            thinkingOptions: [{ id: "max", label: "Max" }],
            defaultThinkingOptionId: "max",
          },
          { id: "hidden", isSelectable: false },
        ],
      },
      {
        provider: "codex",
        status: "unavailable",
        models: [{ id: "gpt-5.6-sol" }],
      },
    ],
  });

  assert.deepEqual(result, [
    {
      providerId: "claude",
      providerLabel: "Claude",
      modelId: "claude-fable-5",
      modelLabel: "Fable 5",
      description: "Most powerful",
      modeId: "auto",
      thinkingOptions: [{ id: "max", label: "Max", description: null }],
      defaultThinkingOptionId: "max",
    },
  ]);
});
