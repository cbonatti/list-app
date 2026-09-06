import { useMutation, useQuery } from "convex/react";
import { Stack, useRouter } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, ScrollView, View } from "react-native";
import {
  Body as Text,
  Help,
  Button,
  Screen,
  Subtitle,
  Title,
} from "../../components/ui";
import { api } from "../../convex/_generated/api";
import { Id } from "../../convex/_generated/dataModel";
import { defaultListName } from "../../lib/list-name";
import { colors, spacing } from "../../lib/theme";

export default function HistoryScreen() {
  const router = useRouter();
  const lists = useQuery(api.lists.history);
  const [selected, setSelected] = useState<Id<"lists">>();
  const detail = useQuery(
    api.lists.historyDetail,
    selected ? { listId: selected } : "skip",
  );
  const restore = useMutation(api.lists.restore);
  const duplicate = useMutation(api.lists.duplicate);
  const [busy, setBusy] = useState(false);
  async function open(listId: Id<"lists">, copy: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      const id = copy
        ? await duplicate({ listId, name: defaultListName() })
        : (await restore({ listId }), listId);
      router.replace(`/(app)/list/${id}`);
    } catch (err) {
      Alert.alert(
        "Histórico",
        err instanceof Error ? err.message : "Não foi possível abrir a lista.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <Screen>
      <Stack.Screen options={{ title: "Histórico" }} />
      <ScrollView contentContainerStyle={{ paddingBottom: 48 }}>
        <Title>Listas anteriores</Title>
        <Subtitle>Consulte e reutilize suas compras anteriores.</Subtitle>
        <Help message="Toque numa lista para ver os itens. Em Opções, Restaurar reabre a mesma lista com as marcações deste aparelho. Repetir cria uma lista nova, sem marcações." />
        {lists === undefined ? (
          <Text>Carregando…</Text>
        ) : lists.length === 0 ? (
          <Text style={{ marginTop: spacing.lg }}>
            Nenhuma lista arquivada.
          </Text>
        ) : (
          lists.map((list) => (
            <View
              key={list._id}
              style={{
                marginTop: spacing.lg,
                backgroundColor: colors.white,
                padding: spacing.md,
                borderRadius: 12,
              }}
            >
              <View
                style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
              >
                <Pressable
                  style={{ flex: 1, minHeight: 48, justifyContent: "center" }}
                  accessibilityRole="button"
                  accessibilityLabel={`Ver itens de ${list.name}`}
                  accessibilityState={{ expanded: selected === list._id }}
                  onPress={() =>
                    setSelected(selected === list._id ? undefined : list._id)
                  }
                >
                  <Text
                    style={{ fontFamily: "Figtree_600SemiBold", fontSize: 18 }}
                  >
                    {list.name}
                  </Text>
                  <Text style={{ color: colors.pencil, fontSize: 14 }}>
                    Arquivada em{" "}
                    {new Date(list.archivedAt!).toLocaleDateString("pt-BR")} ·{" "}
                    {selected === list._id ? "Ocultar" : "Ver itens"}
                  </Text>
                </Pressable>
                <Button
                  label="Opções"
                  variant="link"
                  compact
                  disabled={busy}
                  onPress={() =>
                    Alert.alert(list.name, "O que deseja fazer?", [
                      { text: "Cancelar", style: "cancel" },
                      {
                        text: "Repetir lista",
                        onPress: () => open(list._id, true),
                      },
                      {
                        text: "Restaurar",
                        onPress: () => open(list._id, false),
                      },
                    ])
                  }
                />
              </View>
              {selected === list._id &&
                (detail === undefined ? (
                  <Text>Carregando itens…</Text>
                ) : detail.items.length === 0 ? (
                  <Text>Lista vazia.</Text>
                ) : (
                  detail.items.map((item) => (
                    <Text key={item._id} style={{ marginVertical: 5 }}>
                      {item.name}
                      {item.quantity !== undefined
                        ? ` · ${item.quantity} ${item.unit ?? ""}`
                        : ""}
                    </Text>
                  ))
                ))}
            </View>
          ))
        )}
      </ScrollView>
    </Screen>
  );
}
