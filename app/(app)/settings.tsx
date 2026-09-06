import { useAuth } from "@clerk/expo";
import { useMutation, useQuery } from "convex/react";
import { clearSnapshots } from "../../lib/snapshot";
import { Stack, useRouter } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, View } from "react-native";
import {
  Body as Text,
  Help,
  Button,
  Field,
  Screen,
  Subtitle,
  Title,
} from "../../components/ui";
import { api } from "../../convex/_generated/api";
import { colors, spacing } from "../../lib/theme";

export default function SettingsScreen() {
  const router = useRouter();
  const { signOut } = useAuth();
  const granted = useQuery(api.links.listGranted);
  const addEmail = useMutation(api.links.addEmail);
  const remove = useMutation(api.links.remove);
  const [email, setEmail] = useState("");

  function confirmAdd() {
    Alert.alert(
      "Compartilhar listas",
      `${email.trim().toLowerCase()} poderá ver e editar todas as suas listas ativas. Confirme o endereço.`,
      [
        { text: "Cancelar", style: "cancel" },
        { text: "Compartilhar", onPress: onAdd },
      ],
    );
  }

  async function onAdd() {
    try {
      await addEmail({ email });
      setEmail("");
    } catch (err) {
      Alert.alert(
        "Não adicionou",
        err instanceof Error ? err.message : "Tente de novo.",
      );
    }
  }

  return (
    <Screen style={{ paddingHorizontal: 0 }}>
      <Stack.Screen options={{ title: "Permissões" }} />
      <ScrollView
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: 48 }}
      >
        <Title>Quem vê as suas listas</Title>
        <Subtitle>Escolha quem pode ver e editar suas listas.</Subtitle>
        <Help message="Adicione o email usado pela outra pessoa no app. Ela terá acesso a todas as suas listas ativas. Para você também ver as listas dela, ela precisa adicionar seu email. Remover o acesso vale quando o aparelho dela sincronizar; cópias offline podem continuar disponíveis até lá." />
        <Field
          label="Email"
          autoCapitalize="none"
          keyboardType="email-address"
          value={email}
          onChangeText={setEmail}
        />
        <Button
          label="Adicionar"
          onPress={confirmAdd}
          disabled={!email.trim()}
        />
        <Text style={styles.section}>Na lista</Text>
        {(granted ?? []).map((link) => (
          <View key={link._id} style={styles.row}>
            <View>
              <Text style={styles.email}>{link.email}</Text>
              <Text style={styles.status}>
                {link.toId ? "Conta ligada" : "Aguardando essa pessoa entrar"}
              </Text>
            </View>
            <Pressable
              onPress={() =>
                remove({ linkId: link._id }).catch(() =>
                  Alert.alert(
                    "Permissões",
                    "Não foi possível remover o acesso.",
                  ),
                )
              }
            >
              <Text style={styles.remove}>Tirar</Text>
            </Pressable>
          </View>
        ))}
        {granted?.length === 0 ? (
          <Text style={styles.status}>Ninguém ainda.</Text>
        ) : null}
        <View style={{ marginTop: spacing.xl }}>
          <Button
            variant="ghost"
            label="Gerenciar categorias"
            onPress={() => router.push("/(app)/categories")}
          />
          <Button
            variant="ghost"
            label="Dicionário de produtos"
            onPress={() => router.push("/(app)/dictionary")}
          />
          <Button
            variant="ghost"
            label="Sair da conta"
            onPress={async () => {
              try {
                await clearSnapshots();
                await signOut();
                router.replace("/(auth)/sign-in");
              } catch {
                Alert.alert("Conta", "Não foi possível sair. Tente novamente.");
              }
            }}
          />
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: {
    marginTop: spacing.xl,
    marginBottom: spacing.sm,
    fontFamily: "IBMPlexMono_500Medium",
    fontSize: 14,
    letterSpacing: 0.2,
    color: colors.pencil,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: colors.white,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    padding: spacing.md,
    marginBottom: spacing.sm,
  },
  email: {
    fontFamily: "Figtree_600SemiBold",
    fontSize: 16,
    color: colors.ink,
  },
  status: {
    fontFamily: "Figtree_400Regular",
    fontSize: 13,
    color: colors.pencil,
    marginTop: 2,
  },
  remove: {
    fontFamily: "Figtree_600SemiBold",
    color: colors.tomato,
  },
});
