import { useMutation, useQuery } from "convex/react";
import { Link, Stack, useRouter } from "expo-router";
import { useAuth } from "@clerk/expo";
import { pruneSnapshots } from "../../lib/snapshot";
import { OfflineAccess } from "../../components/offline-access";
import { useEffect, useState } from "react";
import {
  Alert,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Button, Field, Screen, Subtitle, Title } from "../../components/ui";
import { api } from "../../convex/_generated/api";
import { colors, spacing } from "../../lib/theme";

export default function HomeScreen() {
  const router = useRouter();
  const { userId } = useAuth();
  const mine = useQuery(api.lists.listMine);
  const linked = useQuery(api.lists.listLinked);
  const create = useMutation(api.lists.create);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");

  useEffect(() => {
    if (userId && mine && linked)
      pruneSnapshots(
        [
          ...mine.map((l) => l._id),
          ...linked.flatMap((g) => g.lists.map((l) => l._id)),
        ],
        userId,
      ).catch(() => undefined);
  }, [mine, linked, userId]);

  async function onCreate() {
    const trimmed = name.trim();
    if (!trimmed) return;
    try {
      const id = await create({ name: trimmed });
      setName("");
      setCreating(false);
      router.push(`/(app)/list/${id}`);
    } catch {
      Alert.alert("Lista", "Não foi possível criar a lista. Tente novamente.");
    }
  }

  return (
    <Screen style={{ paddingHorizontal: 0 }}>
      <Stack.Screen
        options={{
          title: "Lista",
          headerRight: () => (
            <Link href="/(app)/settings" asChild>
              <Pressable>
                <Text style={styles.headerLink}>Permissões</Text>
              </Pressable>
            </Link>
          ),
        }}
      />
      <FlatList
        data={mine ?? []}
        keyExtractor={(item) => item._id}
        contentContainerStyle={{ paddingBottom: 48 }}
        ListHeaderComponent={
          <View style={styles.header}>
            <Title>Hoje no mercado</Title>
            <Subtitle>
              Suas listas. Quem você ligou por email vê as mesmas compras, sem o
              riscado.
            </Subtitle>
            {creating ? (
              <View>
                <Field
                  label="Nome da lista"
                  value={name}
                  onChangeText={setName}
                  autoFocus
                />
                <Button label="Criar" onPress={onCreate} />
                <Button
                  variant="ghost"
                  label="Cancelar"
                  onPress={() => setCreating(false)}
                />
              </View>
            ) : (
              <Button
                label="Nova lista"
                onPress={() => {
                  const today = new Date();
                  const day = String(today.getDate()).padStart(2, "0");
                  const month = String(today.getMonth() + 1).padStart(2, "0");
                  setName(`Mercado: ${day}/${month}/${today.getFullYear()}`);
                  setCreating(true);
                }}
              />
            )}
            <OfflineAccess />
            <Text style={styles.section}>Minhas listas</Text>
          </View>
        }
        renderItem={({ item }) => (
          <Pressable
            onPress={() => router.push(`/(app)/list/${item._id}`)}
            style={styles.card}
          >
            <View style={styles.ticket} />
            <Text style={styles.cardTitle}>{item.name}</Text>
          </Pressable>
        )}
        ListEmptyComponent={
          mine === undefined ? (
            <Text style={styles.empty}>Carregando…</Text>
          ) : (
            <Text style={styles.empty}>Nenhuma lista ainda.</Text>
          )
        }
        ListFooterComponent={
          <View>
            {(linked ?? []).map((group) => (
              <View key={group.ownerId}>
                <Text style={styles.section}>Listas de {group.ownerName}</Text>
                {group.lists.map((item) => (
                  <Pressable
                    key={item._id}
                    onPress={() => router.push(`/(app)/list/${item._id}`)}
                    style={styles.card}
                  >
                    <View style={[styles.ticket, styles.ticketLinked]} />
                    <Text style={styles.cardTitle}>{item.name}</Text>
                  </Pressable>
                ))}
              </View>
            ))}
          </View>
        }
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
  headerLink: {
    fontFamily: "Figtree_600SemiBold",
    color: colors.basil,
    fontSize: 15,
    paddingRight: 8,
  },
  section: {
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
    fontFamily: "IBMPlexMono_500Medium",
    fontSize: 11,
    letterSpacing: 1.6,
    textTransform: "uppercase",
    color: colors.pencil,
  },
  card: {
    marginHorizontal: spacing.lg,
    marginBottom: spacing.sm,
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 2,
    paddingVertical: 18,
    paddingHorizontal: spacing.md,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  ticket: {
    width: 10,
    height: 28,
    backgroundColor: colors.basil,
    borderRadius: 1,
  },
  ticketLinked: {
    backgroundColor: colors.tomato,
  },
  cardTitle: {
    fontFamily: "Figtree_600SemiBold",
    fontSize: 18,
    color: colors.ink,
  },
  empty: {
    paddingHorizontal: spacing.lg,
    fontFamily: "Figtree_400Regular",
    color: colors.pencil,
  },
});
