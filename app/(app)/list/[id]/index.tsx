import { useMutation, useQuery } from "convex/react";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Modal,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { useAuth } from "@clerk/expo";
import { useHeaderHeight } from "expo-router/react-navigation";
import { defaultListName } from "../../../../lib/list-name";
import { useListArchive } from "../../../../lib/use-list-archive";
import { parseQuantityInput } from "../../../../lib/item-input";
import { AisleHeader, ItemRow } from "../../../../components/list-ui";
import { RecorderButton } from "../../../../components/recorder";
import { Body as Text, Button, Field } from "../../../../components/ui";
import { api } from "../../../../convex/_generated/api";
import { Id } from "../../../../convex/_generated/dataModel";
import { loadChecks, saveChecks } from "../../../../lib/checks";
import {
  loadSnapshot,
  saveSnapshot,
  removeSnapshot,
} from "../../../../lib/snapshot";
import { colors, spacing } from "../../../../lib/theme";
import { uploadRecording, voiceFlagOn } from "../../../../lib/voice";

export default function ListScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const listId = id as Id<"lists">;
  const router = useRouter();
  const headerHeight = useHeaderHeight();
  const { userId } = useAuth();
  const archive = useMutation(api.lists.archive);
  const { archiving, startArchive } = useListArchive({
    archive: () => archive({ listId }),
    clearCache: async () => {
      if (userId) await removeSnapshot(listId, userId);
    },
    leave: () => router.replace("/(app)"),
    onError: () =>
      Alert.alert("Lista", "Não foi possível arquivar. Tente novamente."),
  });
  const data = useQuery(
    api.lists.get,
    listId && !archiving ? { listId } : "skip",
  );
  const pending = useQuery(
    api.audio.latestPending,
    listId && !archiving ? { listId } : "skip",
  );
  const voice = useQuery(api.audio.voiceStatus);
  const frequents = useQuery(
    api.frequents.suggest,
    listId && !archiving ? { listId } : "skip",
  );
  const moveItem = useMutation(api.items.move);
  const duplicate = useMutation(api.lists.duplicate);
  const [copying, setCopying] = useState(false);
  const [ordering, setOrdering] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const addItem = useMutation(api.items.add);
  const updateItem = useMutation(api.items.update);
  const renameList = useMutation(api.lists.rename);
  const removeItem = useMutation(api.items.remove);
  const generateUploadUrl = useMutation(api.audio.generateUploadUrl);
  const startIntake = useMutation(api.audio.startIntake);

  const [snapshot, setSnapshot] = useState<typeof data | null>(null);
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [draft, setDraft] = useState("");
  const [manualOpen, setManualOpen] = useState(false);
  const [categoryId, setCategoryId] = useState<Id<"categories"> | undefined>();
  const [uploading, setUploading] = useState(false);
  const uploadInFlight = useRef(false);
  const [quantityText, setQuantityText] = useState("");
  const [unit, setUnit] = useState("");
  const [editingId, setEditingId] = useState<Id<"items"> | null>(null);
  const [saving, setSaving] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [listName, setListName] = useState("");
  const checksRef = useRef(checks);
  const [checksReady, setChecksReady] = useState(false);

  useEffect(() => {
    if (!listId || !userId) return;
    let cancelled = false;
    setSnapshot(null);
    setChecksReady(false);
    loadChecks(listId)
      .then((value) => {
        if (!cancelled) {
          checksRef.current = value;
          setChecks(value);
          setChecksReady(true);
        }
      })
      .catch(() =>
        Alert.alert("Marcações", "Não foi possível ler as marcações."),
      );
    loadSnapshot(listId, userId)
      .then((stored) => {
        if (stored && !cancelled)
          setSnapshot({
            list: { name: stored.listName } as never,
            ownerName: stored.ownerName,
            role: "editor",
            categories: stored.categories as never,
            items: stored.items as never,
          });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [listId, userId]);

  useEffect(() => {
    if (!data || !listId || !userId) return;
    saveSnapshot(
      listId,
      {
        listName: data.list.name,
        ownerName: data.ownerName,
        categories: data.categories,
        items: data.items,
        savedAt: Date.now(),
      },
      userId,
    ).catch(() => undefined);
    setSnapshot(null);
    if (!categoryId && data.categories[0]) {
      setCategoryId(data.categories[0]._id);
    }
  }, [categoryId, data, listId, userId]);

  const view = data ?? snapshot;
  const grouped = useMemo(() => {
    if (!view) return [];
    const byId = new Map(view.categories.map((c) => [c._id, c]));
    const fallback = view.categories.find((c) => c.isFallback);
    const buckets = view.categories.map((c) => ({
      category: c,
      items: view.items.filter((item) => item.categoryId === c._id),
    }));
    const orphans = view.items.filter(
      (item) => !item.categoryId || !byId.has(item.categoryId),
    );
    if (orphans.length && fallback) {
      const bucket = buckets.find((b) => b.category._id === fallback._id);
      if (bucket)
        bucket.items = [...bucket.items, ...orphans].sort(
          (a, b) => a.sortOrder - b.sortOrder,
        );
    }
    return buckets.filter((b) => b.items.length > 0);
  }, [view]);

  async function onToggle(itemId: string) {
    if (!checksReady) return;
    const next = { ...checksRef.current, [itemId]: !checksRef.current[itemId] };
    checksRef.current = next;
    setChecks(next);
    if (listId)
      await saveChecks(listId, next).catch(() =>
        Alert.alert("Marcações", "Não foi possível salvar."),
      );
  }

  function resetComposer() {
    setDraft("");
    setQuantityText("");
    setUnit("");
    setEditingId(null);
    setManualOpen(false);
    Keyboard.dismiss();
  }
  async function onAdd() {
    if (!listId || !draft.trim() || saving) return;
    setSaving(true);
    try {
      const quantity = parseQuantityInput(quantityText);
      if (editingId)
        await updateItem({
          itemId: editingId,
          name: draft,
          quantity: quantity ?? null,
          unit: unit || null,
          categoryId,
        });
      else
        await addItem({
          listId,
          name: draft,
          quantity,
          unit: unit || undefined,
          categoryId,
        });
      resetComposer();
    } catch (err) {
      Alert.alert(
        "Item",
        err instanceof Error ? err.message : "Não foi possível salvar.",
      );
    } finally {
      setSaving(false);
    }
  }
  function itemOptions(itemId: Id<"items">) {
    const item = data?.items.find((i) => i._id === itemId);
    if (!item) return;
    Alert.alert(item.name, "O que deseja fazer?", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Editar",
        onPress: () => {
          setManualOpen(true);
          setEditingId(itemId);
          setDraft(item.name);
          setQuantityText(item.quantity?.toString() ?? "");
          setUnit(item.unit ?? "");
          setCategoryId(item.categoryId);
        },
      },
      {
        text: "Remover",
        style: "destructive",
        onPress: () => onDelete(itemId),
      },
    ]);
  }
  async function onRename() {
    if (!listName.trim()) return;
    try {
      await renameList({ listId, name: listName });
      setRenaming(false);
    } catch {
      Alert.alert("Lista", "Não foi possível renomear.");
    }
  }
  function onDelete(itemId: Id<"items">) {
    Alert.alert("Remover item", "Tira esse item da lista?", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Remover",
        style: "destructive",
        onPress: () =>
          removeItem({ itemId }).catch(() =>
            Alert.alert("Item", "Não foi possível remover."),
          ),
      },
    ]);
  }

  function onArchive() {
    if (!listId) return;
    Alert.alert("Arquivar lista", "Ela some da home.", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Arquivar",
        style: "destructive",
        onPress: startArchive,
      },
    ]);
  }

  function openReview(intakeId: Id<"intakes">) {
    router.push({
      pathname: "/(app)/list/[id]/review",
      params: { id: listId, intakeId },
    });
  }

  async function onRecorded(uri: string) {
    if (!listId || uploadInFlight.current) return;
    if (voice && !voice.enabled) {
      Alert.alert(
        "Voz",
        "A voz está indisponível. Você pode adicionar os itens na mão.",
      );
      return;
    }
    uploadInFlight.current = true;
    setUploading(true);
    try {
      const uploadUrl = await generateUploadUrl({ listId });
      const storageId = await uploadRecording(uri, uploadUrl);
      const intakeId = await startIntake({ listId, storageId });
      openReview(intakeId);
    } catch (err) {
      Alert.alert(
        "Áudio",
        err instanceof Error ? err.message : "Não deu para enviar o áudio.",
      );
    } finally {
      uploadInFlight.current = false;
      setUploading(false);
    }
  }

  const showVoice =
    Platform.OS !== "web" &&
    voiceFlagOn &&
    voice?.enabled &&
    data &&
    !editingId;

  if (archiving)
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.paper,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Text>Arquivando lista…</Text>
      </View>
    );

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.paper }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={headerHeight}
    >
      <Stack.Screen
        options={{
          title: view?.list.name ?? "Lista",
          headerRight: data
            ? () => (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Menu da lista"
                  accessibilityState={{ expanded: menuOpen }}
                  hitSlop={8}
                  onPress={() => {
                    Keyboard.dismiss();
                    setMenuOpen(true);
                  }}
                >
                  <Text style={[styles.archive, { color: colors.basil }]}>
                    Menu ⋮
                  </Text>
                </Pressable>
              )
            : undefined,
        }}
      />
      <Modal
        visible={menuOpen || renaming}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!copying) {
            setMenuOpen(false);
            setRenaming(false);
          }
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{
            flex: 1,
            justifyContent: "center",
            backgroundColor: "#0008",
            padding: 24,
          }}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            accessibilityRole="button"
            accessibilityLabel="Fechar menu"
            disabled={copying}
            onPress={() => {
              setMenuOpen(false);
              setRenaming(false);
            }}
          />
          <View
            accessibilityViewIsModal
            style={{
              backgroundColor: colors.white,
              padding: 20,
              borderRadius: 16,
            }}
          >
            {menuOpen ? (
              <>
                <Text style={styles.pendingTitle}>Ações da lista</Text>
                {data?.role === "owner" && (
                  <Button
                    label="Renomear"
                    variant="ghost"
                    disabled={copying}
                    onPress={() => {
                      setListName(data.list.name);
                      setMenuOpen(false);
                      setRenaming(true);
                    }}
                  />
                )}
                <Button
                  label={ordering ? "Concluir ordenação" : "Reordenar itens"}
                  variant="ghost"
                  disabled={copying}
                  onPress={() => {
                    setOrdering(!ordering);
                    setMenuOpen(false);
                  }}
                />
                {data?.role === "owner" && (
                  <>
                    <Button
                      label={copying ? "Copiando…" : "Repetir lista"}
                      variant="ghost"
                      disabled={copying}
                      onPress={async () => {
                        if (copying) return;
                        setCopying(true);
                        try {
                          const id = await duplicate({
                            listId,
                            name: defaultListName(),
                          });
                          setMenuOpen(false);
                          router.push(`/(app)/list/${id}`);
                        } catch {
                          Alert.alert(
                            "Lista",
                            "Não foi possível repetir a lista.",
                          );
                        } finally {
                          setCopying(false);
                        }
                      }}
                    />
                    <Button
                      label="Arquivar"
                      variant="danger"
                      disabled={copying}
                      onPress={() => {
                        setMenuOpen(false);
                        onArchive();
                      }}
                    />
                  </>
                )}
                <Button
                  label="Fechar"
                  variant="ghost"
                  disabled={copying}
                  onPress={() => setMenuOpen(false)}
                />
              </>
            ) : (
              <>
                <Field
                  label="Nome da lista"
                  value={listName}
                  onChangeText={setListName}
                  autoFocus
                />
                <Button
                  label="Salvar"
                  onPress={onRename}
                  disabled={!listName.trim()}
                />
                <Button
                  variant="ghost"
                  label="Cancelar"
                  onPress={() => setRenaming(false)}
                />
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>
      <ScrollView
        style={{ flex: 1 }}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 32 }}
      >
        {data && data.items.length > 0 && (
          <Text style={styles.hint}>
            Toque para marcar. Segure um item para editar ou remover.
          </Text>
        )}
        {pending && !uploading ? (
          <Pressable
            onPress={() => openReview(pending._id)}
            style={styles.pending}
          >
            <Text style={styles.pendingTitle}>
              {pending.status === "done"
                ? "Revisão pronta"
                : pending.status === "failed"
                  ? "A voz falhou"
                  : "Processando o áudio"}
            </Text>
            <Text style={styles.pendingBody}>
              {pending.status === "failed"
                ? (pending.error ?? "Abre para revisar o que deu.")
                : "Toque para ver o que a voz entendeu."}
            </Text>
          </Pressable>
        ) : null}
        {!view ? (
          <Text style={styles.hint}>Sem cache e sem rede ainda.</Text>
        ) : (
          grouped.map(({ category, items }) => (
            <View key={category._id}>
              <AisleHeader name={category.name} color={category.color} />
              {items.map((item, index) => (
                <View key={item._id}>
                  <ItemRow
                    name={item.name}
                    quantity={item.quantity}
                    unit={item.unit}
                    checked={!!checks[item._id]}
                    onToggle={() => onToggle(item._id)}
                    onLongPress={
                      data
                        ? () => itemOptions(item._id as Id<"items">)
                        : undefined
                    }
                  />
                  {ordering && data && (
                    <View
                      style={{
                        flexDirection: "row",
                        justifyContent: "flex-end",
                        paddingHorizontal: 16,
                        gap: 16,
                      }}
                    >
                      <Button
                        label="Subir"
                        variant="ghost"
                        disabled={index === 0}
                        onPress={() =>
                          moveItem({ itemId: item._id, direction: "up" }).catch(
                            () =>
                              Alert.alert("Item", "Não foi possível mover."),
                          )
                        }
                      />
                      <Button
                        label="Descer"
                        variant="ghost"
                        disabled={index === items.length - 1}
                        onPress={() =>
                          moveItem({
                            itemId: item._id,
                            direction: "down",
                          }).catch(() =>
                            Alert.alert("Item", "Não foi possível mover."),
                          )
                        }
                      />
                    </View>
                  )}
                </View>
              ))}
            </View>
          ))
        )}
        {view && grouped.length === 0 ? (
          <Text style={styles.hint}>
            Lista vazia. Adiciona o primeiro item.
          </Text>
        ) : null}
      </ScrollView>
      {data ? (
        <ScrollView
          style={{ flexGrow: 0, flexShrink: 1 }}
          contentContainerStyle={styles.composer}
          keyboardShouldPersistTaps="handled"
        >
          {manualOpen ? (
            <>
              {!editingId && !!frequents?.length && (
                <View>
                  <Text style={styles.hint}>
                    Frequentes · toque para preencher
                  </Text>
                  <ScrollView horizontal keyboardShouldPersistTaps="handled">
                    {frequents.map((item) => (
                      <Pressable
                        key={item.name}
                        style={styles.chip}
                        onPress={() => {
                          setDraft(item.name);
                          setQuantityText(item.quantity?.toString() ?? "");
                          setUnit(item.unit ?? "");
                          setCategoryId(item.categoryId);
                        }}
                      >
                        <Text>
                          {item.name} · {item.count} listas
                        </Text>
                      </Pressable>
                    ))}
                  </ScrollView>
                </View>
              )}
              <ScrollView
                horizontal
                keyboardShouldPersistTaps="handled"
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.cats}
              >
                {data.categories.map((cat) => (
                  <Pressable
                    key={cat._id}
                    onPress={() => setCategoryId(cat._id)}
                    style={[
                      styles.chip,
                      categoryId === cat._id && styles.chipOn,
                    ]}
                  >
                    <View
                      style={[styles.chipDot, { backgroundColor: cat.color }]}
                    />
                    <Text
                      style={[
                        styles.chipText,
                        categoryId === cat._id && styles.chipTextOn,
                      ]}
                    >
                      {cat.name}
                    </Text>
                  </Pressable>
                ))}
              </ScrollView>
              <Field
                label="Item"
                autoFocus
                value={draft}
                onChangeText={setDraft}
                onSubmitEditing={onAdd}
                returnKeyType="done"
              />
              <View style={{ flexDirection: "row", gap: 12 }}>
                <View style={{ flex: 1 }}>
                  <Field
                    label="Quantidade"
                    value={quantityText}
                    onChangeText={setQuantityText}
                    keyboardType="decimal-pad"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Field
                    label="Unidade"
                    value={unit}
                    onChangeText={setUnit}
                    placeholder="un, kg, L…"
                  />
                </View>
              </View>
              <Button
                label={
                  saving ? "Salvando…" : editingId ? "Salvar item" : "Adicionar"
                }
                onPress={onAdd}
                disabled={saving || !draft.trim()}
              />
              <Button
                variant="ghost"
                label={editingId ? "Cancelar edição" : "Cancelar"}
                disabled={saving}
                onPress={resetComposer}
              />
            </>
          ) : (
            <Button label="Adicionar" onPress={() => setManualOpen(true)} />
          )}
          {showVoice ? (
            <RecorderButton busy={uploading} onRecorded={onRecorded} />
          ) : null}
        </ScrollView>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  archive: {
    fontFamily: "Figtree_600SemiBold",
    color: colors.tomato,
    paddingRight: 8,
  },
  hint: {
    padding: spacing.lg,
    fontFamily: "Figtree_400Regular",
    color: colors.pencil,
  },
  pending: {
    margin: spacing.lg,
    padding: spacing.md,
    backgroundColor: colors.tile,
    borderWidth: 1,
    borderColor: colors.basil,
    borderRadius: 10,
  },
  pendingTitle: {
    fontFamily: "Figtree_600SemiBold",
    fontSize: 16,
    color: colors.ink,
  },
  pendingBody: {
    marginTop: 4,
    fontFamily: "Figtree_400Regular",
    color: colors.pencil,
  },
  composer: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: colors.cream,
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.lg,
  },
  cats: {
    gap: spacing.sm,
    paddingTop: spacing.md,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    backgroundColor: colors.white,
  },
  chipOn: {
    borderColor: colors.basil,
    backgroundColor: colors.tile,
  },
  chipDot: {
    width: 8,
    height: 8,
    borderRadius: 1,
  },
  chipText: {
    fontFamily: "Figtree_500Medium",
    fontSize: 13,
    color: colors.pencil,
  },
  chipTextOn: {
    color: colors.ink,
  },
});

export function ErrorBoundary({
  error,
  retry,
}: import("expo-router").ErrorBoundaryProps) {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { userId } = useAuth();
  const accessLost = /Sem permissão|arquivada|Lista não encontrada/.test(
    error.message,
  );
  useEffect(() => {
    if (accessLost && id && userId)
      removeSnapshot(id, userId).catch(() => undefined);
  }, [accessLost, id, userId]);
  return (
    <View
      style={{
        flex: 1,
        justifyContent: "center",
        padding: 24,
        backgroundColor: colors.paper,
      }}
    >
      <Text style={{ color: colors.ink, fontSize: 18 }}>
        {accessLost
          ? "Esta lista não está mais disponível para sua conta."
          : "Não foi possível abrir a lista."}
      </Text>
      {!accessLost && <Button label="Tentar novamente" onPress={retry} />}
      <Button
        variant="ghost"
        label="Voltar às listas"
        onPress={() => router.replace("/(app)")}
      />
    </View>
  );
}
