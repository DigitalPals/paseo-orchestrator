export function projectQueryKey(hostId: string): readonly string[] {
  return ["paseo-orchestrator", "projects", "registered-catalog-v2", hostId];
}
