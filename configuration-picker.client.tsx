import type { PluginTheme } from "@getpaseo/plugin";
import React, { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { mixHexColors } from "./theme.logic";

export interface ConfigurationChoice {
  id: string;
  label: string;
  description?: string;
  meta?: string;
}

interface ConfigurationPickerProps {
  accessibilityLabel: string;
  compact: boolean;
  disabled?: boolean;
  label: string;
  onClose(): void;
  onSelect(id: string): void;
  onToggle(): void;
  open: boolean;
  options: readonly ConfigurationChoice[];
  placeholder: string;
  searchable?: boolean;
  testID: string;
  theme: PluginTheme;
  valueId: string | null;
}

export function ConfigurationPicker({
  accessibilityLabel,
  compact,
  disabled = false,
  label,
  onClose,
  onSelect,
  onToggle,
  open,
  options,
  placeholder,
  searchable = false,
  testID,
  theme,
  valueId,
}: ConfigurationPickerProps) {
  const [search, setSearch] = useState("");
  const selected = options.find((option) => option.id === valueId) ?? null;
  const normalizedSearch = search.trim().toLocaleLowerCase();
  const filteredOptions = normalizedSearch
    ? options.filter((option) =>
        `${option.label}\n${option.meta ?? ""}\n${option.description ?? ""}`
          .toLocaleLowerCase()
          .includes(normalizedSearch),
      )
    : options;
  const showSearch = searchable && options.length > 6;

  useEffect(() => {
    if (!open) setSearch("");
  }, [open]);

  const raisedSurface = mixHexColors(theme.colors.surface0, theme.colors.foreground, 0.04);
  const controlSurface = mixHexColors(theme.colors.surface0, theme.colors.foreground, 0.075);

  const styles = useMemo(
    () =>
      StyleSheet.create({
        field: {
          gap: 5,
        },
        label: {
          color: theme.colors.foreground,
          fontSize: 12,
          lineHeight: 17,
          fontWeight: "600",
        },
        control: {
          minHeight: compact ? 46 : 50,
          flexDirection: "row",
          alignItems: "center",
          gap: 10,
          paddingVertical: compact ? 7 : 8,
          paddingHorizontal: 10,
          borderWidth: 1,
          borderColor: open ? theme.colors.accent : "transparent",
          borderRadius: 9,
          backgroundColor: raisedSurface,
        },
        controlPressed: {
          opacity: 0.74,
        },
        disabled: {
          opacity: 0.55,
        },
        controlCopy: {
          flex: 1,
          gap: 2,
        },
        value: {
          color: selected ? theme.colors.foreground : theme.colors.foregroundMuted,
          fontSize: 13,
          lineHeight: 18,
          fontWeight: selected ? "600" : "500",
        },
        subvalue: {
          color: theme.colors.foregroundMuted,
          fontSize: 10,
          lineHeight: 14,
        },
        chevron: {
          color: theme.colors.foregroundMuted,
          fontSize: 17,
          lineHeight: 21,
          transform: [{ rotate: open ? "180deg" : "0deg" }],
        },
        menu: {
          borderRadius: 9,
          overflow: "hidden",
          backgroundColor: controlSurface,
        },
        searchBox: {
          padding: 8,
        },
        searchInput: {
          color: theme.colors.foreground,
          borderRadius: 7,
          backgroundColor: raisedSurface,
          paddingVertical: 8,
          paddingHorizontal: 10,
          fontSize: 12,
          lineHeight: 17,
        },
        resultMeta: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          paddingVertical: 6,
          paddingHorizontal: 10,
        },
        metaText: {
          color: theme.colors.foregroundMuted,
          fontSize: 10,
          lineHeight: 14,
        },
        clearButton: {
          paddingVertical: 3,
          paddingHorizontal: 2,
        },
        clearText: {
          color: theme.colors.accent,
          fontSize: 10,
          lineHeight: 14,
          fontWeight: "600",
        },
        optionList: {
          maxHeight: compact ? 220 : 260,
        },
        option: {
          gap: 2,
          paddingVertical: 9,
          paddingHorizontal: 11,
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
        optionHeader: {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
        },
        optionLabel: {
          flex: 1,
          color: theme.colors.foreground,
          fontSize: 12,
          lineHeight: 17,
          fontWeight: "600",
        },
        optionMeta: {
          color: theme.colors.foregroundMuted,
          fontSize: 9,
          lineHeight: 13,
          fontWeight: "700",
          textTransform: "uppercase",
          letterSpacing: 0.35,
        },
        optionDescription: {
          color: theme.colors.foregroundMuted,
          fontSize: 10,
          lineHeight: 15,
        },
        selectedText: {
          color: theme.colors.accentForeground,
        },
        empty: {
          color: theme.colors.foregroundMuted,
          fontSize: 11,
          lineHeight: 16,
          paddingVertical: 14,
          paddingHorizontal: 11,
        },
      }),
    [compact, open, selected, theme],
  );

  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <Pressable
        accessibilityLabel={accessibilityLabel}
        accessibilityRole="button"
        accessibilityState={{ disabled, expanded: open }}
        disabled={disabled}
        onPress={onToggle}
        testID={`${testID}-trigger`}
        style={({ pressed }) => [
          styles.control,
          pressed ? styles.controlPressed : null,
          disabled ? styles.disabled : null,
        ]}
      >
        <View style={styles.controlCopy}>
          <Text numberOfLines={1} style={styles.value}>
            {selected?.label ?? placeholder}
          </Text>
          {selected?.meta || selected?.description ? (
            <Text numberOfLines={1} style={styles.subvalue}>
              {selected.meta ?? selected.description}
            </Text>
          ) : null}
        </View>
        <Text aria-hidden style={styles.chevron}>
          ⌄
        </Text>
      </Pressable>

      {open ? (
        <View style={styles.menu} testID={`${testID}-menu`}>
          {showSearch ? (
            <>
              <View style={styles.searchBox}>
                <TextInput
                  accessibilityLabel={`Search ${label.toLocaleLowerCase()}`}
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoFocus={!compact}
                  onChangeText={setSearch}
                  placeholder={`Search ${label.toLocaleLowerCase()}…`}
                  placeholderTextColor={theme.colors.foregroundMuted}
                  style={styles.searchInput}
                  value={search}
                />
              </View>
              <View style={styles.resultMeta}>
                <Text accessibilityLiveRegion="polite" style={styles.metaText}>
                  {filteredOptions.length} {filteredOptions.length === 1 ? "result" : "results"}
                </Text>
                {search ? (
                  <Pressable
                    accessibilityLabel={`Clear ${label.toLocaleLowerCase()} search`}
                    accessibilityRole="button"
                    hitSlop={8}
                    onPress={() => setSearch("")}
                    style={styles.clearButton}
                  >
                    <Text style={styles.clearText}>Clear</Text>
                  </Pressable>
                ) : null}
              </View>
            </>
          ) : null}

          {filteredOptions.length > 0 ? (
            <ScrollView
              keyboardShouldPersistTaps="handled"
              nestedScrollEnabled
              style={styles.optionList}
            >
              {filteredOptions.map((option) => {
                const optionSelected = option.id === valueId;
                return (
                  <Pressable
                    accessibilityLabel={`Select ${option.label}`}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: optionSelected }}
                    key={option.id}
                    onPress={() => {
                      onSelect(option.id);
                      onClose();
                    }}
                    style={({ pressed }) => [
                      styles.option,
                      optionSelected ? styles.selectedOption : null,
                      pressed ? styles.optionPressed : null,
                    ]}
                  >
                    <View style={styles.optionHeader}>
                      <Text
                        numberOfLines={1}
                        style={[
                          styles.optionLabel,
                          optionSelected ? styles.selectedText : null,
                        ]}
                      >
                        {option.label}
                      </Text>
                      {option.meta ? (
                        <Text
                          style={[
                            styles.optionMeta,
                            optionSelected ? styles.selectedText : null,
                          ]}
                        >
                          {option.meta}
                        </Text>
                      ) : null}
                    </View>
                    {option.description ? (
                      <Text
                        numberOfLines={2}
                        style={[
                          styles.optionDescription,
                          optionSelected ? styles.selectedText : null,
                        ]}
                      >
                        {option.description}
                      </Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          ) : (
            <Text style={styles.empty}>No matching options.</Text>
          )}
        </View>
      ) : null}
    </View>
  );
}
