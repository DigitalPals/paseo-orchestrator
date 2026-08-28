import { defineRpc } from "@getpaseo/plugin/server";
import { z } from "zod";

export const ReasoningOptionSchema = z.object({
  id: z.string(),
  label: z.string(),
  description: z.string().nullable(),
});

export const OrchestrationModelOptionSchema = z.object({
  providerId: z.string(),
  providerLabel: z.string(),
  modelId: z.string(),
  modelLabel: z.string(),
  description: z.string().nullable(),
  modeId: z.string().nullable(),
  thinkingOptions: z.array(ReasoningOptionSchema),
  defaultThinkingOptionId: z.string().nullable(),
});

export const listOrchestrationCatalogRpc = defineRpc({
  name: "orchestration.catalog.list",
  input: z.object({}),
  output: z.object({
    models: z.array(OrchestrationModelOptionSchema),
  }),
});

export type OrchestrationModelOption = z.infer<typeof OrchestrationModelOptionSchema>;
export type ReasoningOption = z.infer<typeof ReasoningOptionSchema>;
