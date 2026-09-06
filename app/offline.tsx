import { Stack, useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Alert, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AisleHeader, ItemRow } from "../components/list-ui";
import { Button, Subtitle, Title } from "../components/ui";
import { loadSavedLists, type ListSnapshot } from "../lib/snapshot";
import { loadChecks, saveChecks } from "../lib/checks";
import { colors, spacing } from "../lib/theme";

export default function OfflineScreen() {
  const router = useRouter();
  const [lists, setLists] = useState<Record<string, ListSnapshot>>({});
  const [selected, setSelected] = useState<string | null>(null);
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [loaded, setLoaded] = useState(false);
  const [checksReady, setChecksReady] = useState(false);
  const currentChecks = useRef(checks);
  useEffect(() => {
    loadSavedLists()
      .then(setLists)
      .catch(() =>
        Alert.alert(
          "Listas salvas",
          "Não foi possível ler os dados do aparelho.",
        ),
      )
      .finally(() => setLoaded(true));
  }, []);
  useEffect(() => {
    let cancelled = false;
    setChecksReady(false);
    if (selected)
      loadChecks(selected)
        .then((value) => {
          if (!cancelled) {
            currentChecks.current = value;
            setChecks(value);
            setChecksReady(true);
          }
        })
        .catch(() =>
          Alert.alert("Marcações", "Não foi possível ler as marcações."),
        );
    return () => {
      cancelled = true;
    };
  }, [selected]);
  const list = selected ? lists[selected] : null;
  function toggle(itemId: string) {
    if (!selected || !checksReady) return;
    const next = {
      ...currentChecks.current,
      [itemId]: !currentChecks.current[itemId],
    };
    currentChecks.current = next;
    setChecks(next);
    saveChecks(selected, next).catch(() =>
      Alert.alert("Marcações", "Não foi possível salvar a marcação."),
    );
  }
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.paper }}>
      <Stack.Screen options={{ headerShown: false }} />
      <ScrollView
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: 48 }}
      >
        <Title>{list?.listName ?? "Listas salvas"}</Title>
        <Subtitle>
          Disponíveis neste aparelho. Você pode marcar as compras sem internet.
        </Subtitle>
        {list ? (
          <>
            <Subtitle>
              Salva em {new Date(list.savedAt).toLocaleString("pt-BR")}. As
              alterações de outras pessoas aparecem ao voltar online.
            </Subtitle>
            {list.categories.map((category) => {
              const items = list.items.filter(
                (item) =>
                  item.categoryId === category._id ||
                  (category.isFallback &&
                    !list.categories.some((c) => c._id === item.categoryId)),
              );
              return items.length ? (
                <View key={category._id}>
                  <AisleHeader name={category.name} color={category.color} />
                  {items.map((item) => (
                    <ItemRow
                      key={item._id}
                      name={item.name}
                      quantity={item.quantity}
                      unit={item.unit}
                      checked={!!checks[item._id]}
                      onToggle={() => toggle(item._id)}
                      onLongPress={() => {}}
                    />
                  ))}
                </View>
              ) : null;
            })}
            {list.items.length === 0 && <Subtitle>Lista vazia.</Subtitle>}
            <Button
              variant="ghost"
              label="Ver outras listas salvas"
              onPress={() => setSelected(null)}
            />
          </>
        ) : (
          <>
            {!loaded && <Subtitle>Carregando listas salvas…</Subtitle>}
            {loaded && Object.keys(lists).length === 0 && (
              <Subtitle>
                Abra uma lista com internet para salvá-la aqui.
              </Subtitle>
            )}
            {Object.entries(lists).map(([id, snapshot]) => (
              <Button
                key={id}
                variant="ghost"
                label={`${snapshot.listName} · ${snapshot.ownerName}`}
                onPress={() => setSelected(id)}
              />
            ))}
          </>
        )}
        <Button
          label="Voltar ao app online"
          onPress={() => router.replace("/")}
        />
      </ScrollView>
    </SafeAreaView>
  );
}
