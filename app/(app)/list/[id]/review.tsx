import { useMutation, useQuery } from "convex/react";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { parseQuantityInput } from "../../../../lib/item-input";
import { Button, Field } from "../../../../components/ui";
import { api } from "../../../../convex/_generated/api";
import { Id } from "../../../../convex/_generated/dataModel";
import { colors, spacing } from "../../../../lib/theme";

type Row = {
  key: string;
  raw: string;
  name: string;
  quantity?: number;
  quantityText?: string;
  unit?: string;
  categoryId?: Id<"categories">;
};

function rowsFromDraft(
  items: {
    raw: string;
    name: string;
    quantity?: number;
    unit?: string;
    categoryId?: Id<"categories">;
  }[],
): Row[] {
  return items.map((item, index) => ({
    key: `${item.raw}-${index}`,
    raw: item.raw,
    name: item.name,
    quantity: item.quantity,
    quantityText: item.quantity?.toString() ?? "",
    unit: item.unit,
    categoryId: item.categoryId,
  }));
}

export default function ReviewScreen() {
  const { id, intakeId } = useLocalSearchParams<{
    id: string;
    intakeId: string;
  }>();
  const listId = id as Id<"lists">;
  const parsedIntake = intakeId as Id<"intakes">;
  const router = useRouter();

  const intake = useQuery(
    api.audio.getIntake,
    parsedIntake ? { intakeId: parsedIntake } : "skip",
  );
  const list = useQuery(api.lists.get, listId ? { listId } : "skip");
  const commitItems = useMutation(api.audio.commitItems);
  const discardIntake = useMutation(api.audio.discardIntake);
  const processAudio = useMutation(api.audio.processAudio);

  const [rows, setRows] = useState<Row[]>([]);
  const [seeded, setSeeded] = useState(false);
  const [line, setLine] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (seeded || !intake) return;
    if (intake.status === "done" && intake.draftItems) {
      setRows(rowsFromDraft(intake.draftItems));
      setSeeded(true);
    }
  }, [intake, seeded]);

  const fallback = list?.categories.find((c) => c.isFallback);

  function updateRow(key: string, patch: Partial<Row>) {
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  }

  function addLine(text: string, categoryId?: Id<"categories">) {
    const name = text.trim();
    if (!name) return;
    setRows((current) => [
      ...current,
      {
        key: `${Date.now()}-${name}`,
        raw: name,
        name,
        categoryId: categoryId ?? fallback?._id,
      },
    ]);
    setSeeded(true);
  }

  function addTranscriptLines() {
    const text = intake?.transcript?.trim();
    if (!text) return;
    const parts = text
      .split(/[,;\n]| e /i)
      .map((part) => part.trim())
      .filter(Boolean);
    setRows((current) => [
      ...current,
      ...parts.map((name, index) => ({
        key: `${Date.now()}-${index}-${name}`,
        raw: name,
        name,
        categoryId: fallback?._id,
      })),
    ]);
    setSeeded(true);
  }

  async function onCommit() {
    if (!parsedIntake) return;
    let items;
    try {
      items = rows
        .map((row) => ({
          name: row.name.trim(),
          quantity: parseQuantityInput(row.quantityText ?? ""),
          unit: row.unit,
          categoryId: row.categoryId,
          raw: row.raw,
        }))
        .filter((row) => row.name);
    } catch (err) {
      Alert.alert(
        "Quantidade",
        err instanceof Error ? err.message : "Quantidade inválida",
      );
      return;
    }
    if (items.length === 0) {
      Alert.alert("Revisão", "Não tem item para gravar.");
      return;
    }
    setSaving(true);
    try {
      await commitItems({ intakeId: parsedIntake, items });
      router.back();
    } catch (err) {
      Alert.alert(
        "Não gravou",
        err instanceof Error ? err.message : "Tenta de novo.",
      );
    } finally {
      setSaving(false);
    }
  }

  function onDiscard() {
    Alert.alert("Descartar", "Joga fora essa revisão?", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Descartar",
        style: "destructive",
        onPress: async () => {
          try {
            if (parsedIntake) await discardIntake({ intakeId: parsedIntake });
            router.back();
          } catch {
            Alert.alert("Revisão", "Não foi possível descartar.");
          }
        },
      },
    ]);
  }

  const status = intake?.status;
  const canEdit =
    !intake?.committedAt &&
    (status === "done" || (status === "failed" && !!intake?.transcript));

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.paper }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <Stack.Screen options={{ title: "Revisão" }} />
      <ScrollView contentContainerStyle={styles.body}>
        {intake?.committedAt && (
          <Text>Esta revisão já foi concluída ou descartada.</Text>
        )}
        {status === "transcribing" ? (
          <StatusBlock
            title="Ouvindo o áudio"
            body="Transformando sua gravação em texto."
          />
        ) : null}
        {status === "classifying" ? (
          <StatusBlock
            title="Separando os itens"
            body="Organizando os itens nas categorias da lista."
          />
        ) : null}
        {intake?.transcript ? (
          <View style={styles.transcript}>
            <Text style={styles.label}>O que ouvi</Text>
            <Text style={styles.transcriptText}>{intake.transcript}</Text>
          </View>
        ) : null}
        {status === "failed" && intake ? (
          <View style={styles.errorBox}>
            <Text style={styles.errorTitle}>Não fechou sozinho</Text>
            <Text style={styles.errorBody}>
              {intake.error ?? "Tenta de novo ou adiciona por linha."}
            </Text>
            {parsedIntake ? (
              <Button
                label="Tentar de novo"
                onPress={() =>
                  processAudio({ intakeId: parsedIntake }).catch((err) =>
                    Alert.alert(
                      "Voz",
                      err instanceof Error
                        ? err.message
                        : "Não foi possível tentar novamente.",
                    ),
                  )
                }
              />
            ) : null}
            {intake.transcript ? (
              <Button
                variant="ghost"
                label="Usar o texto por linha"
                onPress={addTranscriptLines}
              />
            ) : null}
          </View>
        ) : null}
        {canEdit
          ? rows.map((row) => (
              <View key={row.key} style={styles.card}>
                <Field
                  label="Item"
                  value={row.name}
                  onChangeText={(name) => updateRow(row.key, { name })}
                />
                <View style={styles.qtyRow}>
                  <View style={{ flex: 1 }}>
                    <Field
                      label="Qtd"
                      value={row.quantityText ?? ""}
                      keyboardType="decimal-pad"
                      onChangeText={(quantityText) =>
                        updateRow(row.key, { quantityText })
                      }
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Field
                      label="Unidade"
                      value={row.unit ?? ""}
                      onChangeText={(unit) =>
                        updateRow(row.key, { unit: unit || undefined })
                      }
                    />
                  </View>
                </View>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.cats}
                >
                  {list?.categories.map((cat) => (
                    <Pressable
                      key={cat._id}
                      onPress={() =>
                        updateRow(row.key, { categoryId: cat._id })
                      }
                      style={[
                        styles.chip,
                        row.categoryId === cat._id && styles.chipOn,
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          row.categoryId === cat._id && styles.chipTextOn,
                        ]}
                      >
                        {cat.name}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
                <Button
                  variant="ghost"
                  label="Remover"
                  onPress={() =>
                    setRows((current) =>
                      current.filter((item) => item.key !== row.key),
                    )
                  }
                />
              </View>
            ))
          : null}
        {canEdit ? (
          <View style={styles.card}>
            <Field
              label="Adicionar na mão"
              value={line}
              onChangeText={setLine}
              onSubmitEditing={() => {
                addLine(line);
                setLine("");
              }}
              returnKeyType="done"
            />
            <Button
              variant="ghost"
              label="Incluir linha"
              onPress={() => {
                addLine(line);
                setLine("");
              }}
              disabled={!line.trim()}
            />
          </View>
        ) : null}
      </ScrollView>
      {canEdit ? (
        <View style={styles.footer}>
          <Button
            label={saving ? "Gravando…" : "Gravar na lista"}
            onPress={onCommit}
            disabled={saving || rows.every((row) => !row.name.trim())}
          />
          <Button variant="ghost" label="Descartar" onPress={onDiscard} />
        </View>
      ) : (
        <View style={styles.footer}>
          <Button variant="ghost" label="Cancelar" onPress={onDiscard} />
        </View>
      )}
    </KeyboardAvoidingView>
  );
}

function StatusBlock({ title, body }: { title: string; body: string }) {
  return (
    <View style={styles.status}>
      <ActivityIndicator color={colors.basil} />
      <Text style={styles.statusTitle}>{title}</Text>
      <Text style={styles.statusBody}>{body}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  body: {
    padding: spacing.lg,
    paddingBottom: 48,
    gap: spacing.md,
  },
  label: {
    fontFamily: "IBMPlexMono_500Medium",
    fontSize: 11,
    letterSpacing: 1.4,
    textTransform: "uppercase",
    color: colors.pencil,
    marginBottom: spacing.xs,
  },
  transcript: {
    backgroundColor: colors.cream,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.md,
    borderRadius: 2,
  },
  transcriptText: {
    fontFamily: "Figtree_400Regular",
    fontSize: 16,
    lineHeight: 22,
    color: colors.ink,
  },
  status: {
    alignItems: "center",
    paddingVertical: spacing.lg,
    gap: spacing.sm,
  },
  statusTitle: {
    fontFamily: "Figtree_600SemiBold",
    fontSize: 18,
    color: colors.ink,
  },
  statusBody: {
    fontFamily: "Figtree_400Regular",
    textAlign: "center",
    color: colors.pencil,
  },
  errorBox: {
    borderWidth: 1,
    borderColor: colors.tomato,
    padding: spacing.md,
    borderRadius: 2,
    backgroundColor: colors.white,
  },
  errorTitle: {
    fontFamily: "Figtree_600SemiBold",
    fontSize: 16,
    color: colors.tomato,
  },
  errorBody: {
    marginTop: 6,
    fontFamily: "Figtree_400Regular",
    color: colors.ink,
  },
  card: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.md,
    paddingTop: 4,
    borderRadius: 2,
  },
  qtyRow: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  cats: {
    gap: spacing.sm,
    paddingTop: spacing.md,
  },
  chip: {
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 2,
    backgroundColor: colors.cream,
  },
  chipOn: {
    borderColor: colors.basil,
    backgroundColor: colors.tile,
  },
  chipText: {
    fontFamily: "Figtree_500Medium",
    fontSize: 13,
    color: colors.pencil,
  },
  chipTextOn: {
    color: colors.ink,
  },
  footer: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: colors.cream,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
  },
});
