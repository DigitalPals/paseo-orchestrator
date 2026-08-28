import { useMutation, useQuery } from "@tanstack/react-query";
import { type PluginSurfaceProps, usePaseo, useRpc } from "@getpaseo/plugin";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  DEFAULT_IMPLEMENTER_MODEL,
  DEFAULT_ORCHESTRATOR_MODEL,
  findModelOption,
  modelOptionKey,
  selectDefaultModel,
  selectReasoningOption,
} from "./catalog.logic";
import { listOrchestrationCatalogRpc, type OrchestrationModelOption } from "./catalog.shared";
import {
  ConfigurationPicker,
  type ConfigurationChoice,
} from "./configuration-picker.client";
import {
  createSingleFlightGuard,
  launchOrchestration,
  type OrchestrationAgentSelection,
  type OrchestrationIntent,
  type OrchestrationLaunchInput,
  type OrchestrationProjectTarget,
} from "./orchestration.shared";
import { projectQueryKey } from "./projects.logic";
import { listProjectsRpc } from "./projects.shared";
import { mixHexColors } from "./theme.logic";

type ConfigurationPickerId =
  | "orchestrator-model"
  | "orchestrator-effort"
  | "implementer-model"
  | "implementer-effort";

export function OrchestrationSurface({ theme, layout, host }: PluginSurfaceProps) {
  const paseo = usePaseo();
  const callListProjects = useRpc(listProjectsRpc);
  const callListCatalog = useRpc(listOrchestrationCatalogRpc);
  const taskInputRef = useRef<TextInput>(null);
  const launchGuard = useRef(createSingleFlightGuard()).current;
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [intent, setIntent] = useState<OrchestrationIntent>("chat");
  const [task, setTask] = useState("");
  const [launchHostId, setLaunchHostId] = useState<string | null>(null);
  const [openConfigurationPicker, setOpenConfigurationPicker] =
    useState<ConfigurationPickerId | null>(null);
  const [orchestratorModelKey, setOrchestratorModelKey] = useState<string | null>(null);
  const [orchestratorThinkingId, setOrchestratorThinkingId] = useState<string | null>(null);
  const [implementerModelKey, setImplementerModelKey] = useState<string | null>(null);
  const [implementerThinkingId, setImplementerThinkingId] = useState<string | null>(null);

  const projectQuery = useQuery({
    queryKey: projectQueryKey(host.id),
    queryFn: () => callListProjects({}),
  });
  const catalogQuery = useQuery({
    queryKey: ["paseo-orchestrator", "catalog", host.id],
    queryFn: () => callListCatalog({}),
  });
  const projects = projectQuery.data?.projects ?? [];
  const models = catalogQuery.data?.models ?? [];
  const selectedProject = projects.find((project) => project.id === selectedProjectId) ?? null;
  const launchProject = useMemo<OrchestrationProjectTarget | null>(() => {
    if (!selectedProject) return null;
    return {
      name: selectedProject.name,
      rootPath: selectedProject.rootPath,
      projectId: selectedProject.id,
    };
  }, [selectedProject]);
  const orchestratorModel = findModelOption(models, orchestratorModelKey);
  const implementerModel = findModelOption(models, implementerModelKey);
  const orchestratorSelection = useMemo(
    () => buildAgentSelection(orchestratorModel, orchestratorThinkingId),
    [orchestratorModel, orchestratorThinkingId],
  );
  const implementerSelection = useMemo(
    () => buildAgentSelection(implementerModel, implementerThinkingId),
    [implementerModel, implementerThinkingId],
  );
  const modelChoices = useMemo<ConfigurationChoice[]>(
    () =>
      models.map((model) => ({
        id: modelOptionKey(model),
        label: model.modelLabel,
        meta: model.providerLabel,
        ...(model.description ? { description: model.description } : {}),
      })),
    [models],
  );
  const providerCount = useMemo(
    () => new Set(models.map((model) => model.providerId)).size,
    [models],
  );
  const orchestratorEffortChoices = useMemo(
    () => reasoningChoices(orchestratorModel),
    [orchestratorModel],
  );
  const implementerEffortChoices = useMemo(
    () => reasoningChoices(implementerModel),
    [implementerModel],
  );

  const launch = useCallback(
    (input: OrchestrationLaunchInput) => launchOrchestration(paseo, input),
    [paseo],
  );
  const mutation = useMutation({ mutationFn: launch });
  const launchSucceededOnCurrentHost = mutation.isSuccess && launchHostId === host.id;
  const formLocked = mutation.isPending || launchSucceededOnCurrentHost;
  const launchBlocker = useMemo(() => {
    if (!launchProject) return "Choose a Paseo project to continue.";
    if (!task.trim()) {
      return intent === "chat"
        ? "Tell the orchestrator what you want to chat about."
        : "Tell the orchestrator what you want to plan.";
    }
    if (catalogQuery.isLoading) return "Loading the available agent models.";
    if (catalogQuery.error) return "Reload the model catalog to continue.";
    if (models.length === 0) return "No launchable agent models are available on this host.";
    if (!orchestratorSelection) return "Choose an orchestrator model and reasoning effort.";
    if (!implementerSelection) return "Choose a delegated-agent model and reasoning effort.";
    return null;
  }, [
    catalogQuery.error,
    catalogQuery.isLoading,
    implementerSelection,
    intent,
    launchProject,
    models.length,
    orchestratorSelection,
    task,
  ]);
  const canLaunch = launchBlocker === null && !formLocked;

  useEffect(() => {
    setSelectedProjectId(null);
    setPickerOpen(false);
    setIntent("chat");
    setTask("");
    setLaunchHostId(null);
    setOpenConfigurationPicker(null);
    setOrchestratorModelKey(null);
    setOrchestratorThinkingId(null);
    setImplementerModelKey(null);
    setImplementerThinkingId(null);
    mutation.reset();
  }, [host.id]);

  useEffect(() => {
    if (!catalogQuery.data) return;
    const defaultOrchestrator = selectDefaultModel(models, DEFAULT_ORCHESTRATOR_MODEL);
    const defaultImplementer = selectDefaultModel(models, DEFAULT_IMPLEMENTER_MODEL);
    setOrchestratorModelKey((current) =>
      findModelOption(models, current)
        ? current
        : defaultOrchestrator
          ? modelOptionKey(defaultOrchestrator)
          : null,
    );
    setImplementerModelKey((current) =>
      findModelOption(models, current)
        ? current
        : defaultImplementer
          ? modelOptionKey(defaultImplementer)
          : null,
    );
  }, [catalogQuery.data, models]);

  useEffect(() => {
    setOrchestratorThinkingId((current) =>
      selectReasoningOption(orchestratorModel, current),
    );
  }, [orchestratorModel]);

  useEffect(() => {
    setImplementerThinkingId((current) =>
      selectReasoningOption(implementerModel, current),
    );
  }, [implementerModel]);

  const handleLaunch = useCallback(async () => {
    if (
      !launchProject ||
      !task.trim() ||
      !orchestratorSelection ||
      !implementerSelection ||
      formLocked
    ) {
      return;
    }
    setPickerOpen(false);
    setOpenConfigurationPicker(null);
    setLaunchHostId(host.id);
    try {
      await launchGuard.run(() =>
        mutation.mutateAsync({
          project: launchProject,
          task,
          intent,
          orchestrator: orchestratorSelection,
          implementer: implementerSelection,
        }),
      );
    } catch {
      // React Query owns and renders the launch error state.
    }
  }, [
    formLocked,
    host.id,
    implementerSelection,
    intent,
    launchGuard,
    launchProject,
    mutation,
    orchestratorSelection,
    task,
  ]);

  const handleStartAnother = useCallback(() => {
    mutation.reset();
    setLaunchHostId(null);
    setTask("");
    taskInputRef.current?.focus();
  }, [mutation]);

  const selectOrchestratorModel = useCallback(
    (key: string) => {
      const model = findModelOption(models, key);
      setOrchestratorModelKey(model ? key : null);
      setOrchestratorThinkingId((current) => selectReasoningOption(model, current));
    },
    [models],
  );

  const selectImplementerModel = useCallback(
    (key: string) => {
      const model = findModelOption(models, key);
      setImplementerModelKey(model ? key : null);
      setImplementerThinkingId((current) => selectReasoningOption(model, current));
    },
    [models],
  );

  const raisedSurface = mixHexColors(theme.colors.surface0, theme.colors.foreground, 0.04);
  const controlSurface = mixHexColors(theme.colors.surface0, theme.colors.foreground, 0.075);
  const subtleAccentSurface = mixHexColors(raisedSurface, theme.colors.accent, 0.14);
  const selectedControlSurface = mixHexColors(controlSurface, theme.colors.accent, 0.14);
  const dangerSurface = mixHexColors(raisedSurface, theme.colors.statusDanger, 0.12);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        screen: {
          flex: 1,
          backgroundColor: theme.colors.surface0,
        },
        content: {
          width: "100%",
          maxWidth: 860,
          alignSelf: "center",
          paddingHorizontal: layout.compact ? 16 : 28,
          paddingTop: layout.compact ? 16 : 24,
          paddingBottom: layout.compact ? 24 : 36,
          gap: layout.compact ? 14 : 18,
        },
        header: {
          gap: 7,
        },
        eyebrow: {
          alignSelf: "flex-start",
          flexDirection: "row",
          alignItems: "center",
          gap: 7,
          paddingVertical: 5,
          paddingHorizontal: 9,
          borderRadius: 999,
          backgroundColor: subtleAccentSurface,
        },
        eyebrowDot: {
          width: 7,
          height: 7,
          borderRadius: 999,
          backgroundColor: theme.colors.accent,
        },
        eyebrowText: {
          color: theme.colors.accent,
          fontSize: 11,
          fontWeight: "700",
          letterSpacing: 0.7,
        },
        title: {
          color: theme.colors.foreground,
          fontSize: layout.compact ? 25 : 31,
          lineHeight: layout.compact ? 31 : 37,
          fontWeight: "700",
          letterSpacing: -0.5,
        },
        body: {
          maxWidth: 680,
          color: theme.colors.foregroundMuted,
          fontSize: 14,
          lineHeight: 20,
        },
        workflow: {
          flexDirection: layout.compact ? "column" : "row",
          borderRadius: 12,
          overflow: "hidden",
          backgroundColor: raisedSurface,
        },
        workflowItem: {
          flex: 1,
          flexDirection: "row",
          alignItems: "flex-start",
          gap: 10,
          paddingVertical: 10,
          paddingHorizontal: 12,
        },
        workflowDivider: layout.compact
          ? {
              height: 3,
              backgroundColor: controlSurface,
            }
          : {
              width: 3,
              backgroundColor: controlSurface,
            },
        workflowNumber: {
          color: theme.colors.accent,
          fontSize: 12,
          lineHeight: 18,
          fontWeight: "700",
        },
        workflowCopy: {
          flex: 1,
          gap: 2,
        },
        workflowTitle: {
          color: theme.colors.foreground,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "600",
        },
        workflowDescription: {
          color: theme.colors.foregroundMuted,
          fontSize: 12,
          lineHeight: 17,
        },
        form: {
          borderRadius: 14,
          overflow: "hidden",
          backgroundColor: raisedSurface,
        },
        section: {
          gap: 12,
          padding: layout.compact ? 14 : 17,
        },
        divider: {
          height: 6,
          backgroundColor: theme.colors.surface0,
        },
        sectionHeader: {
          flexDirection: "row",
          alignItems: "flex-start",
          gap: 11,
        },
        sectionNumber: {
          width: 27,
          height: 27,
          borderRadius: 999,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: theme.colors.accent,
        },
        sectionNumberText: {
          color: theme.colors.accentForeground,
          fontSize: 12,
          fontWeight: "700",
        },
        sectionHeaderCopy: {
          flex: 1,
          gap: 2,
        },
        sectionTitle: {
          color: theme.colors.foreground,
          fontSize: 16,
          lineHeight: 21,
          fontWeight: "700",
        },
        sectionDescription: {
          color: theme.colors.foregroundMuted,
          fontSize: 12,
          lineHeight: 17,
        },
        field: {
          gap: 7,
        },
        fieldHeader: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        },
        label: {
          flex: 1,
          color: theme.colors.foreground,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "600",
        },
        metaText: {
          color: theme.colors.foregroundMuted,
          fontSize: 11,
          lineHeight: 16,
        },
        hint: {
          color: theme.colors.foregroundMuted,
          fontSize: 12,
          lineHeight: 17,
        },
        modeSwitch: {
          flexDirection: "row",
          gap: 4,
          padding: 4,
          borderRadius: 10,
          backgroundColor: controlSurface,
        },
        modeButton: {
          flex: 1,
          minHeight: 38,
          alignItems: "center",
          justifyContent: "center",
          paddingVertical: 9,
          paddingHorizontal: 10,
          borderRadius: 7,
        },
        modeButtonActive: {
          backgroundColor: theme.colors.accent,
        },
        modeButtonPressed: {
          opacity: 0.75,
        },
        modeButtonDisabled: {
          opacity: 0.55,
        },
        modeButtonText: {
          color: theme.colors.foregroundMuted,
          fontSize: 13,
          fontWeight: "600",
        },
        modeButtonTextActive: {
          color: theme.colors.accentForeground,
        },
        input: {
          color: theme.colors.foreground,
          backgroundColor: controlSurface,
          borderRadius: 9,
          paddingVertical: 11,
          paddingHorizontal: 12,
          fontSize: 14,
          lineHeight: 20,
        },
        inputDisabled: {
          opacity: 0.6,
        },
        picker: {
          minHeight: 52,
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          paddingVertical: 10,
          paddingHorizontal: 12,
          borderRadius: 9,
          backgroundColor: selectedProject ? selectedControlSurface : controlSurface,
        },
        pickerPressed: {
          opacity: 0.76,
        },
        pickerCopy: {
          flex: 1,
          gap: 2,
        },
        pickerText: {
          color: theme.colors.foreground,
          fontSize: 14,
          lineHeight: 19,
          fontWeight: "600",
        },
        pickerPlaceholder: {
          color: theme.colors.foregroundMuted,
          fontWeight: "500",
        },
        pickerSubtext: {
          color: theme.colors.foregroundMuted,
          fontSize: 11,
          lineHeight: 16,
        },
        pickerChevron: {
          color: theme.colors.foregroundMuted,
          fontSize: 18,
          lineHeight: 22,
          transform: [{ rotate: pickerOpen ? "180deg" : "0deg" }],
        },
        options: {
          borderRadius: 9,
          overflow: "hidden",
          backgroundColor: controlSurface,
        },
        optionList: {
          maxHeight: 248,
        },
        option: {
          gap: 3,
          paddingVertical: 10,
          paddingHorizontal: 12,
          marginHorizontal: 4,
          marginTop: 4,
          borderRadius: 7,
          backgroundColor: raisedSurface,
        },
        optionPressed: {
          opacity: 0.72,
        },
        selectedOption: {
          backgroundColor: theme.colors.accent,
        },
        optionTitleRow: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
        },
        optionText: {
          flex: 1,
          color: theme.colors.foreground,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "600",
        },
        selectedOptionText: {
          color: theme.colors.accentForeground,
        },
        optionKind: {
          color: theme.colors.foregroundMuted,
          fontSize: 10,
          lineHeight: 14,
          fontWeight: "700",
          textTransform: "uppercase",
          letterSpacing: 0.4,
        },
        optionPath: {
          color: theme.colors.foregroundMuted,
          fontSize: 11,
          lineHeight: 16,
        },
        emptyState: {
          gap: 4,
          paddingVertical: 16,
          paddingHorizontal: 12,
        },
        emptyTitle: {
          color: theme.colors.foreground,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "600",
        },
        emptyDescription: {
          color: theme.colors.foregroundMuted,
          fontSize: 12,
          lineHeight: 17,
        },
        projectToolbar: {
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
        },
        textButton: {
          minHeight: 28,
          justifyContent: "center",
          paddingVertical: 4,
          paddingHorizontal: 2,
        },
        textButtonPressed: {
          opacity: 0.6,
        },
        textButtonText: {
          color: theme.colors.accent,
          fontSize: 12,
          lineHeight: 17,
          fontWeight: "600",
        },
        taskInput: {
          minHeight: layout.compact ? 100 : 116,
          textAlignVertical: "top",
        },
        teamGrid: {
          flexDirection: layout.compact ? "column" : "row",
          alignItems: "stretch",
          gap: 12,
        },
        roleCard: {
          width: layout.compact ? "100%" : undefined,
          flex: layout.compact ? undefined : 1,
          alignSelf: "stretch",
          gap: 10,
          padding: 12,
          borderRadius: 10,
          backgroundColor: controlSurface,
        },
        roleHeader: {
          flexDirection: "row",
          alignItems: "flex-start",
          gap: 9,
          minHeight: 50,
        },
        roleBadge: {
          width: 25,
          height: 25,
          alignItems: "center",
          justifyContent: "center",
          borderRadius: 7,
          backgroundColor: subtleAccentSurface,
        },
        roleBadgeText: {
          color: theme.colors.accent,
          fontSize: 10,
          lineHeight: 14,
          fontWeight: "700",
        },
        roleCopy: {
          flex: 1,
          gap: 2,
        },
        roleTitle: {
          color: theme.colors.foreground,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: "700",
        },
        roleDescription: {
          color: theme.colors.foregroundMuted,
          fontSize: 10,
          lineHeight: 15,
        },
        roleMode: {
          marginTop: "auto",
          color: theme.colors.foregroundMuted,
          fontSize: 10,
          lineHeight: 15,
        },
        configurationRow: {
          flexDirection: "row",
          alignItems: "flex-start",
          gap: 9,
        },
        configurationField: {
          flex: 1,
          minWidth: 0,
        },
        catalogToolbar: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        },
        launchFooter: {
          gap: 12,
          padding: layout.compact ? 14 : 17,
        },
        launchArea: {
          gap: 9,
        },
        launchHint: {
          color: launchBlocker ? theme.colors.foregroundMuted : theme.colors.accent,
          fontSize: 12,
          lineHeight: 17,
        },
        button: {
          minHeight: 46,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 9,
          paddingVertical: 12,
          paddingHorizontal: 16,
          borderRadius: 9,
          backgroundColor: theme.colors.accent,
        },
        buttonPressed: {
          opacity: 0.78,
        },
        disabledButton: {
          backgroundColor: theme.colors.foregroundMuted,
          opacity: 0.55,
        },
        buttonText: {
          color: theme.colors.accentForeground,
          fontSize: 14,
          lineHeight: 20,
          fontWeight: "700",
        },
        statusCard: {
          gap: 10,
          padding: 13,
          borderRadius: 10,
          backgroundColor: controlSurface,
        },
        successCard: {
          backgroundColor: subtleAccentSurface,
        },
        errorCard: {
          borderWidth: 1,
          borderColor: theme.colors.statusDanger,
          backgroundColor: dangerSurface,
        },
        statusHeader: {
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
        },
        statusIcon: {
          width: 22,
          height: 22,
          borderRadius: 999,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: theme.colors.accent,
        },
        statusIconText: {
          color: theme.colors.accentForeground,
          fontSize: 12,
          fontWeight: "700",
        },
        statusTitle: {
          flex: 1,
          color: theme.colors.foreground,
          fontSize: 14,
          lineHeight: 19,
          fontWeight: "700",
        },
        statusText: {
          color: theme.colors.foregroundMuted,
          fontSize: 12,
          lineHeight: 18,
        },
        errorTitle: {
          color: theme.colors.statusDanger,
        },
        secondaryButton: {
          alignSelf: "flex-start",
          minHeight: 36,
          justifyContent: "center",
          paddingVertical: 8,
          paddingHorizontal: 11,
          borderRadius: 8,
          backgroundColor: raisedSurface,
        },
        secondaryButtonPressed: {
          opacity: 0.68,
        },
        secondaryText: {
          color: theme.colors.foreground,
          fontSize: 12,
          lineHeight: 17,
          fontWeight: "600",
        },
      }),
    [layout.compact, launchBlocker, pickerOpen, selectedProject, theme],
  );

  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      style={styles.screen}
      contentContainerStyle={styles.content}
    >
      <View style={styles.header}>
        <View style={styles.eyebrow}>
          <View style={styles.eyebrowDot} />
          <Text style={styles.eyebrowText}>PASEO ORCHESTRATOR</Text>
        </View>
        <Text style={styles.title}>Start an orchestration</Text>
        <Text style={styles.body}>
          Choose a Paseo project, decide whether to chat or plan, and configure the team.
          Your orchestrator stays with you through discussion, implementation, and review.
        </Text>
      </View>

      <View accessibilityLabel="Orchestration workflow" style={styles.workflow}>
        <View style={styles.workflowItem}>
          <Text style={styles.workflowNumber}>01</Text>
          <View style={styles.workflowCopy}>
            <Text style={styles.workflowTitle}>Start together</Text>
            <Text style={styles.workflowDescription}>Discuss the topic or turn it into a concrete plan.</Text>
          </View>
        </View>
        <View style={styles.workflowDivider} />
        <View style={styles.workflowItem}>
          <Text style={styles.workflowNumber}>02</Text>
          <View style={styles.workflowCopy}>
            <Text style={styles.workflowTitle}>Agents implement</Text>
            <Text style={styles.workflowDescription}>Your chosen workers execute after approval.</Text>
          </View>
        </View>
        <View style={styles.workflowDivider} />
        <View style={styles.workflowItem}>
          <Text style={styles.workflowNumber}>03</Text>
          <View style={styles.workflowCopy}>
            <Text style={styles.workflowTitle}>Orchestrator reviews</Text>
            <Text style={styles.workflowDescription}>Changes and tests are checked before handoff.</Text>
          </View>
        </View>
      </View>

      <View style={styles.form}>
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionNumber}>
              <Text style={styles.sectionNumberText}>1</Text>
            </View>
            <View style={styles.sectionHeaderCopy}>
              <Text style={styles.sectionTitle}>Choose the project</Text>
              <Text style={styles.sectionDescription}>
                Select a project already registered in Paseo on {host.label}.
              </Text>
            </View>
          </View>

          <View style={styles.field}>
            <View style={styles.fieldHeader}>
              <Text style={styles.label}>Paseo project</Text>
              <Text style={styles.metaText}>
                {projectQuery.isLoading
                  ? "Loading…"
                  : `${projects.length} ${projects.length === 1 ? "project" : "projects"}`}
              </Text>
            </View>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={
                selectedProject ? `Selected project: ${selectedProject.name}` : "Select project"
              }
              accessibilityState={{ expanded: pickerOpen, disabled: formLocked }}
              disabled={formLocked}
              onPress={() => setPickerOpen((open) => !open)}
              style={({ pressed }) => [
                styles.picker,
                pressed ? styles.pickerPressed : null,
                formLocked ? styles.inputDisabled : null,
              ]}
            >
              <View style={styles.pickerCopy}>
                <Text
                  style={[
                    styles.pickerText,
                    !selectedProject ? styles.pickerPlaceholder : null,
                  ]}
                >
                  {projectQuery.isLoading
                    ? "Loading projects…"
                    : selectedProject?.name ?? "Choose a project"}
                </Text>
                <Text numberOfLines={1} style={styles.pickerSubtext}>
                  {selectedProject?.rootPath ?? `Projects on ${host.label}`}
                </Text>
              </View>
              {projectQuery.isLoading ? (
                <ActivityIndicator color={theme.colors.accent} size="small" />
              ) : (
                <Text aria-hidden style={styles.pickerChevron}>
                  ⌄
                </Text>
              )}
            </Pressable>

            {pickerOpen ? (
              <View style={styles.options}>
                {projects.length > 0 ? (
                  <ScrollView
                    keyboardShouldPersistTaps="handled"
                    nestedScrollEnabled
                    style={styles.optionList}
                  >
                    {projects.map((project) => {
                      const selected = project.id === selectedProjectId;
                      return (
                        <Pressable
                          accessibilityRole="radio"
                          accessibilityLabel={`Select ${project.name}`}
                          accessibilityState={{ checked: selected }}
                          key={project.id}
                          onPress={() => {
                            setSelectedProjectId(project.id);
                            setPickerOpen(false);
                          }}
                          style={({ pressed }) => [
                            styles.option,
                            selected ? styles.selectedOption : null,
                            pressed ? styles.optionPressed : null,
                          ]}
                        >
                          <View style={styles.optionTitleRow}>
                            <Text
                              numberOfLines={1}
                              style={[
                                styles.optionText,
                                selected ? styles.selectedOptionText : null,
                              ]}
                            >
                              {project.name}
                            </Text>
                            <Text
                              style={[
                                styles.optionKind,
                                selected ? styles.selectedOptionText : null,
                              ]}
                            >
                              {project.kind === "non_git" ? "Folder" : project.kind}
                            </Text>
                          </View>
                          <Text
                            numberOfLines={1}
                            style={[
                              styles.optionPath,
                              selected ? styles.selectedOptionText : null,
                            ]}
                          >
                            {project.rootPath}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                ) : !projectQuery.isLoading && !projectQuery.error ? (
                  <View style={styles.emptyState}>
                    <Text style={styles.emptyTitle}>No Paseo projects available</Text>
                    <Text style={styles.emptyDescription}>
                      Create a project in Paseo, then refresh this list.
                    </Text>
                  </View>
                ) : null}
              </View>
            ) : null}

            <View style={styles.projectToolbar}>
              <Text style={styles.hint}>Projects available on {host.label}</Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Refresh projects"
                accessibilityState={{ disabled: projectQuery.isFetching || formLocked }}
                disabled={projectQuery.isFetching || formLocked}
                hitSlop={8}
                onPress={() => void projectQuery.refetch()}
                style={({ pressed }) => [
                  styles.textButton,
                  pressed ? styles.textButtonPressed : null,
                  projectQuery.isFetching || formLocked ? styles.modeButtonDisabled : null,
                ]}
              >
                <Text style={styles.textButtonText}>
                  {projectQuery.isFetching ? "Refreshing…" : "Refresh"}
                </Text>
              </Pressable>
            </View>

            {projectQuery.error ? (
              <View accessibilityRole="alert" style={[styles.statusCard, styles.errorCard]}>
                <Text style={[styles.statusTitle, styles.errorTitle]}>Projects could not load</Text>
                <Text style={styles.statusText}>{projectQuery.error.message}</Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void projectQuery.refetch()}
                  style={({ pressed }) => [
                    styles.secondaryButton,
                    pressed ? styles.secondaryButtonPressed : null,
                  ]}
                >
                  <Text style={styles.secondaryText}>Try again</Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        </View>

        <View style={styles.divider} />

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionNumber}>
              <Text style={styles.sectionNumberText}>2</Text>
            </View>
            <View style={styles.sectionHeaderCopy}>
              <Text style={styles.sectionTitle}>What do you want to plan or chat about?</Text>
              <Text style={styles.sectionDescription}>
                Choose how the orchestrator should begin, then add your topic or outcome.
              </Text>
            </View>
          </View>

          <View
            accessibilityLabel="Starting intent"
            accessibilityRole="radiogroup"
            style={styles.modeSwitch}
          >
            <Pressable
              accessibilityHint="Begin with an open-ended discussion"
              accessibilityRole="radio"
              accessibilityState={{ checked: intent === "chat", disabled: formLocked }}
              disabled={formLocked}
              onPress={() => setIntent("chat")}
              style={({ pressed }) => [
                styles.modeButton,
                intent === "chat" ? styles.modeButtonActive : null,
                pressed ? styles.modeButtonPressed : null,
                formLocked ? styles.modeButtonDisabled : null,
              ]}
            >
              <Text
                style={[
                  styles.modeButtonText,
                  intent === "chat" ? styles.modeButtonTextActive : null,
                ]}
              >
                Chat
              </Text>
            </Pressable>
            <Pressable
              accessibilityHint="Begin by investigating and proposing a concrete plan"
              accessibilityRole="radio"
              accessibilityState={{ checked: intent === "plan", disabled: formLocked }}
              disabled={formLocked}
              onPress={() => setIntent("plan")}
              style={({ pressed }) => [
                styles.modeButton,
                intent === "plan" ? styles.modeButtonActive : null,
                pressed ? styles.modeButtonPressed : null,
                formLocked ? styles.modeButtonDisabled : null,
              ]}
            >
              <Text
                style={[
                  styles.modeButtonText,
                  intent === "plan" ? styles.modeButtonTextActive : null,
                ]}
              >
                Plan
              </Text>
            </Pressable>
          </View>

          <View style={styles.field}>
            <View style={styles.fieldHeader}>
              <Text style={styles.label}>Topic or outcome</Text>
              <Text accessibilityLiveRegion="polite" style={styles.metaText}>
                {task.trim().length === 0 ? "Required" : `${task.trim().length} characters`}
              </Text>
            </View>
            <TextInput
              accessibilityLabel="Topic or outcome"
              accessibilityHint="Required; used to name the workspace and start the orchestrator"
              editable={!formLocked}
              multiline
              numberOfLines={layout.compact ? 4 : 5}
              onChangeText={setTask}
              placeholder={
                intent === "chat"
                  ? "Example: I want to explore why new users get stuck during onboarding…"
                  : "Example: Plan how to improve onboarding so new users reach their first success…"
              }
              placeholderTextColor={theme.colors.foregroundMuted}
              ref={taskInputRef}
              style={[
                styles.input,
                styles.taskInput,
                formLocked ? styles.inputDisabled : null,
              ]}
              value={task}
            />
            <Text style={styles.hint}>
              {intent === "chat"
                ? "Start with a question, idea, or problem you want to think through."
                : "Include the goal, important constraints, and what “done” should look like."}
            </Text>
          </View>
        </View>

        <View style={styles.divider} />

        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionNumber}>
              <Text style={styles.sectionNumberText}>3</Text>
            </View>
            <View style={styles.sectionHeaderCopy}>
              <Text style={styles.sectionTitle}>Configure the team</Text>
              <Text style={styles.sectionDescription}>
                Choose the model and reasoning effort for both orchestration roles.
              </Text>
            </View>
          </View>

          <View style={styles.catalogToolbar}>
            <Text accessibilityLiveRegion="polite" style={styles.hint}>
              {catalogQuery.isLoading
                ? "Loading models from this host…"
                : `${models.length} ${models.length === 1 ? "model" : "models"} across ${providerCount} ${providerCount === 1 ? "provider" : "providers"}`}
            </Text>
            <Pressable
              accessibilityLabel="Refresh agent models"
              accessibilityRole="button"
              accessibilityState={{ disabled: catalogQuery.isFetching || formLocked }}
              disabled={catalogQuery.isFetching || formLocked}
              hitSlop={8}
              onPress={() => void catalogQuery.refetch()}
              style={({ pressed }) => [
                styles.textButton,
                pressed ? styles.textButtonPressed : null,
                catalogQuery.isFetching || formLocked ? styles.modeButtonDisabled : null,
              ]}
            >
              <Text style={styles.textButtonText}>
                {catalogQuery.isFetching ? "Refreshing…" : "Refresh"}
              </Text>
            </Pressable>
          </View>

          {catalogQuery.error ? (
            <View accessibilityRole="alert" style={[styles.statusCard, styles.errorCard]}>
              <Text style={[styles.statusTitle, styles.errorTitle]}>Models could not load</Text>
              <Text style={styles.statusText}>{catalogQuery.error.message}</Text>
              <Pressable
                accessibilityRole="button"
                onPress={() => void catalogQuery.refetch()}
                style={({ pressed }) => [
                  styles.secondaryButton,
                  pressed ? styles.secondaryButtonPressed : null,
                ]}
              >
                <Text style={styles.secondaryText}>Try again</Text>
              </Pressable>
            </View>
          ) : null}

          <View style={styles.teamGrid}>
            <View style={styles.roleCard}>
              <View style={styles.roleHeader}>
                <View style={styles.roleBadge}>
                  <Text style={styles.roleBadgeText}>O</Text>
                </View>
                <View style={styles.roleCopy}>
                  <Text style={styles.roleTitle}>Orchestrator</Text>
                  <Text numberOfLines={2} style={styles.roleDescription}>
                    Chats or plans with you, directs implementation, and reviews the result.
                  </Text>
                </View>
              </View>
              <View style={styles.configurationRow}>
                <View style={styles.configurationField}>
                  <ConfigurationPicker
                    accessibilityLabel="Choose orchestrator model"
                    compact={layout.compact}
                    disabled={formLocked || catalogQuery.isLoading || !!catalogQuery.error}
                    label="Model"
                    onClose={() => setOpenConfigurationPicker(null)}
                    onSelect={selectOrchestratorModel}
                    onToggle={() =>
                      setOpenConfigurationPicker((current) =>
                        current === "orchestrator-model" ? null : "orchestrator-model",
                      )
                    }
                    open={openConfigurationPicker === "orchestrator-model"}
                    options={modelChoices}
                    placeholder={catalogQuery.isLoading ? "Loading models…" : "Choose a model"}
                    searchable
                    testID="orchestrator-model"
                    theme={theme}
                    valueId={orchestratorModelKey}
                  />
                </View>
                <View style={styles.configurationField}>
                  <ConfigurationPicker
                    accessibilityLabel="Choose orchestrator reasoning effort"
                    compact={layout.compact}
                    disabled={
                      formLocked || !orchestratorModel || orchestratorEffortChoices.length === 0
                    }
                    label="Reasoning effort"
                    onClose={() => setOpenConfigurationPicker(null)}
                    onSelect={setOrchestratorThinkingId}
                    onToggle={() =>
                      setOpenConfigurationPicker((current) =>
                        current === "orchestrator-effort" ? null : "orchestrator-effort",
                      )
                    }
                    open={openConfigurationPicker === "orchestrator-effort"}
                    options={orchestratorEffortChoices}
                    placeholder="Provider default"
                    testID="orchestrator-effort"
                    theme={theme}
                    valueId={orchestratorThinkingId}
                  />
                </View>
              </View>
              <Text style={styles.roleMode}>
                Permission mode: {formatIdentifier(orchestratorModel?.modeId ?? "provider default")}
              </Text>
            </View>

            <View style={styles.roleCard}>
              <View style={styles.roleHeader}>
                <View style={styles.roleBadge}>
                  <Text style={styles.roleBadgeText}>A</Text>
                </View>
                <View style={styles.roleCopy}>
                  <Text style={styles.roleTitle}>Delegated agents</Text>
                  <Text numberOfLines={2} style={styles.roleDescription}>
                    This configuration is used for every implementation worker.
                  </Text>
                </View>
              </View>
              <View style={styles.configurationRow}>
                <View style={styles.configurationField}>
                  <ConfigurationPicker
                    accessibilityLabel="Choose delegated agent model"
                    compact={layout.compact}
                    disabled={formLocked || catalogQuery.isLoading || !!catalogQuery.error}
                    label="Model"
                    onClose={() => setOpenConfigurationPicker(null)}
                    onSelect={selectImplementerModel}
                    onToggle={() =>
                      setOpenConfigurationPicker((current) =>
                        current === "implementer-model" ? null : "implementer-model",
                      )
                    }
                    open={openConfigurationPicker === "implementer-model"}
                    options={modelChoices}
                    placeholder={catalogQuery.isLoading ? "Loading models…" : "Choose a model"}
                    searchable
                    testID="implementer-model"
                    theme={theme}
                    valueId={implementerModelKey}
                  />
                </View>
                <View style={styles.configurationField}>
                  <ConfigurationPicker
                    accessibilityLabel="Choose delegated agent reasoning effort"
                    compact={layout.compact}
                    disabled={
                      formLocked || !implementerModel || implementerEffortChoices.length === 0
                    }
                    label="Reasoning effort"
                    onClose={() => setOpenConfigurationPicker(null)}
                    onSelect={setImplementerThinkingId}
                    onToggle={() =>
                      setOpenConfigurationPicker((current) =>
                        current === "implementer-effort" ? null : "implementer-effort",
                      )
                    }
                    open={openConfigurationPicker === "implementer-effort"}
                    options={implementerEffortChoices}
                    placeholder="Provider default"
                    testID="implementer-effort"
                    theme={theme}
                    valueId={implementerThinkingId}
                  />
                </View>
              </View>
              <Text style={styles.roleMode}>
                Permission mode: {formatIdentifier(implementerModel?.modeId ?? "provider default")}
              </Text>
            </View>
          </View>
        </View>

        <View style={styles.divider} />

        <View style={styles.launchFooter}>
          {mutation.error && launchHostId === host.id ? (
            <View accessibilityRole="alert" style={[styles.statusCard, styles.errorCard]}>
              <Text style={[styles.statusTitle, styles.errorTitle]}>Orchestration did not start</Text>
              <Text style={styles.statusText}>{mutation.error.message}</Text>
              <Text style={styles.statusText}>Your project and task are preserved so you can retry.</Text>
            </View>
          ) : null}

          {launchSucceededOnCurrentHost && mutation.data ? (
            <View
              accessibilityLiveRegion="polite"
              style={[styles.statusCard, styles.successCard]}
            >
              <View style={styles.statusHeader}>
                <View style={styles.statusIcon}>
                  <Text style={styles.statusIconText}>✓</Text>
                </View>
                <Text style={styles.statusTitle}>Orchestration started</Text>
              </View>
              <Text style={styles.statusText}>
                “{mutation.data.workspaceName}” is ready. Open the new workspace tab to continue
                {intent === "chat" ? " the conversation" : " planning"} with your orchestrator.
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Start another orchestration"
                onPress={handleStartAnother}
                style={({ pressed }) => [
                  styles.secondaryButton,
                  pressed ? styles.secondaryButtonPressed : null,
                ]}
              >
                <Text style={styles.secondaryText}>Start another orchestration</Text>
              </Pressable>
            </View>
          ) : (
            <View style={styles.launchArea}>
              <Text accessibilityLiveRegion="polite" style={styles.launchHint}>
                {mutation.isPending
                  ? "Checking the selected models, creating the workspace, and starting the orchestrator…"
                  : launchBlocker ?? `Ready to create a workspace on ${host.label}.`}
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Create workspace and start ${intent === "chat" ? "chat" : "planning"}`}
                accessibilityState={{ disabled: !canLaunch }}
                disabled={!canLaunch}
                onPress={() => void handleLaunch()}
                style={({ pressed }) => [
                  styles.button,
                  !canLaunch ? styles.disabledButton : null,
                  pressed && canLaunch ? styles.buttonPressed : null,
                ]}
              >
                {mutation.isPending ? (
                  <ActivityIndicator color={theme.colors.accentForeground} size="small" />
                ) : null}
                <Text style={styles.buttonText}>
                  {mutation.isPending
                    ? "Starting orchestration…"
                    : mutation.isError
                      ? "Try starting again"
                      : `Create workspace and start ${intent === "chat" ? "chat" : "planning"}`}
                </Text>
              </Pressable>
            </View>
          )}
        </View>
      </View>
    </ScrollView>
  );
}

function reasoningChoices(model: OrchestrationModelOption | null): ConfigurationChoice[] {
  return (model?.thinkingOptions ?? []).map((option) => ({
    id: option.id,
    label: option.label,
    ...(option.description ? { description: option.description } : {}),
  }));
}

function buildAgentSelection(
  model: OrchestrationModelOption | null,
  thinkingOptionId: string | null,
): OrchestrationAgentSelection | null {
  if (!model) return null;
  const thinkingOption = model.thinkingOptions.find(
    (option) => option.id === thinkingOptionId,
  );
  if (model.thinkingOptions.length > 0 && !thinkingOption) return null;
  return {
    providerId: model.providerId,
    providerLabel: model.providerLabel,
    modelId: model.modelId,
    modelLabel: model.modelLabel,
    ...(model.modeId ? { modeId: model.modeId } : {}),
    ...(thinkingOption
      ? {
          thinkingOptionId: thinkingOption.id,
          thinkingLabel: thinkingOption.label,
        }
      : {}),
  };
}

function formatIdentifier(value: string): string {
  return value
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (character) => character.toLocaleUpperCase());
}
