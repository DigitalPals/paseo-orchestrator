import { defineRpc } from "@getpaseo/plugin/server";
import { z } from "zod";

export const ProjectOptionSchema = z.object({
  id: z.string(),
  name: z.string(),
  rootPath: z.string(),
  kind: z.enum(["git", "directory", "non_git"]),
});

export const listProjectsRpc = defineRpc({
  name: "orchestration.projects.list",
  input: z.object({}),
  output: z.object({
    projects: z.array(ProjectOptionSchema),
    completeCatalog: z.boolean(),
  }),
});

export type ProjectOption = z.infer<typeof ProjectOptionSchema>;
