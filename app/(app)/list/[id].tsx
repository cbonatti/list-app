import { useMutation, useQuery } from "convex/react";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { AisleHeader, ItemRow } from "../../../components/list-ui";
import { Button, Field } from "../../../components/ui";
import { api } from "../../../convex/_generated/api";
import { Id } from "../../../convex/_generated/dataModel";
import { loadChecks, saveChecks } from "../../../lib/checks";
import { loadSnapshot, saveSnapshot } from "../../../lib/snapshot";
import { colors, spacing } from "../../../lib/theme";

export default function ListScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const listId = id as Id<"lists">;
  const router = useRouter();
  const data = useQuery(api.lists.get, listId ? { listId } : "skip");
  const addItem = useMutation(api.items.add);
  const removeItem = useMutation(api.items.remove);
  const archive = useMutation(api.lists.archive);

  const [snapshot, setSnapshot] = useState<typeof data | null>(null);
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [draft, setDraft] = useState("");
  const [categoryId, setCategoryId] = useState<Id<"categories"> | undefined>();

  useEffect(() => {
    if (!listId) return;
    loadChecks(listId).then(setChecks);
    loadSnapshot(listId).then((stored) => {
      if (stored && !data) {
        setSnapshot({
          list: { name: stored.listName } as never,
          ownerName: stored.ownerName,
          role: "editor",
          categories: stored.categories as never,
          items: stored.items as never,
        });
      }
    });
  }, [listId]);

  useEffect(() => {
    if (!data || !listId) return;
    saveSnapshot(listId, {
      listName: data.list.name,
      ownerName: data.ownerName,
      categories: data.categories,
      items: data.items,
      savedAt: Date.now(),
    });
    setSnapshot(null);
    if (!categoryId && data.categories[0]) {
      setCategoryId(data.categories[0]._id);
    }
  }, [categoryId, data, listId]);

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
      if (bucket) bucket.items = [...bucket.items, ...orphans];
    }
    return buckets.filter((b) => b.items.length > 0);
  }, [view]);

  async function onToggle(itemId: string) {
    const next = { ...checks, [itemId]: !checks[itemId] };
    setChecks(next);
    if (listId) await saveChecks(listId, next);
  }

  async function onAdd() {
    if (!listId || !draft.trim()) return;
    await addItem({
      listId,
      name: draft,
      categoryId,
    });
    setDraft("");
  }

  function onDelete(itemId: Id<"items">) {
    Alert.alert("Remover item", "Tira esse item da lista?", [
      { text: "Cancelar", style: "cancel" },
      {
        text: "Remover",
        style: "destructive",
        onPress: () => removeItem({ itemId }),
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
        onPress: async () => {
          await archive({ listId });
          router.back();
        },
      },
    ]);
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.paper }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <Stack.Screen
        options={{
          title: view?.list.name ?? "Lista",
          headerRight:
            data?.role === "owner"
              ? () => (
                  <Pressable onPress={onArchive}>
                    <Text style={styles.archive}>Arquivar</Text>
                  </Pressable>
                )
              : undefined,
        }}
      />
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        {!view ? (
          <Text style={styles.hint}>Sem cache e sem rede ainda.</Text>
        ) : (
          grouped.map(({ category, items }) => (
            <View key={category._id}>
              <AisleHeader name={category.name} color={category.color} />
              {items.map((item) => (
                <ItemRow
                  key={item._id}
                  name={item.name}
                  quantity={item.quantity}
                  unit={item.unit}
                  checked={!!checks[item._id]}
                  onToggle={() => onToggle(item._id)}
                  onLongPress={() => onDelete(item._id as Id<"items">)}
                />
              ))}
            </View>
          ))
        )}
        {view && grouped.length === 0 ? (
          <Text style={styles.hint}>Lista vazia. Adiciona o primeiro item.</Text>
        ) : null}
      </ScrollView>
      {data ? (
        <View style={styles.composer}>
          <ScrollView
            horizontal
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
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={onAdd}
            returnKeyType="done"
          />
          <Button label="Adicionar" onPress={onAdd} disabled={!draft.trim()} />
        </View>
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
    borderRadius: 2,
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
