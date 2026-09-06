import { useMutation, useQuery } from "convex/react";
import { Stack } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useState } from "react";
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  View,
} from "react-native";
import { Button, Field, Subtitle, Title } from "../../components/ui";
import { api } from "../../convex/_generated/api";
import { Id } from "../../convex/_generated/dataModel";
import { colors, spacing } from "../../lib/theme";

export default function DictionaryScreen() {
  const entries = useQuery(api.productAliases.listMine);
  const save = useMutation(api.productAliases.save);
  const remove = useMutation(api.productAliases.remove);
  const headerHeight = useHeaderHeight();
  const [id, setId] = useState<Id<"productAliases">>();
  const [alias, setAlias] = useState("");
  const [product, setProduct] = useState("");
  const [saving, setSaving] = useState(false);
  function reset() {
    setId(undefined);
    setAlias("");
    setProduct("");
    Keyboard.dismiss();
  }
  async function onSave() {
    if (saving) return;
    setSaving(true);
    try {
      await save({ id, alias, product });
      reset();
    } catch (err) {
      Alert.alert(
        "Dicionário",
        err instanceof Error ? err.message : "Não foi possível salvar.",
      );
    } finally {
      setSaving(false);
    }
  }
  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.paper }}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={headerHeight}
    >
      <Stack.Screen options={{ title: "Dicionário de produtos" }} />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: 48 }}
      >
        <Title>Do seu jeito de falar</Title>
        <Subtitle>
          Cadastre apelidos usados nos áudios. Nas suas listas, “Bob” pode virar
          “leite fermentado”, mesmo quando outra pessoa grava. Maiúsculas e
          minúsculas são equivalentes.
        </Subtitle>
        <Field
          label="Como você fala"
          placeholder="Bob"
          value={alias}
          onChangeText={setAlias}
          maxLength={80}
          editable={!saving}
        />
        <Field
          label="Nome do produto"
          placeholder="Leite fermentado"
          value={product}
          onChangeText={setProduct}
          maxLength={120}
          editable={!saving}
        />
        <Button
          label={
            saving ? "Salvando…" : id ? "Salvar alteração" : "Cadastrar termo"
          }
          onPress={onSave}
          disabled={saving || !alias.trim() || !product.trim()}
        />
        {id && (
          <Button
            label="Cancelar edição"
            variant="ghost"
            onPress={reset}
            disabled={saving}
          />
        )}
        <Subtitle>
          As trocas valem para os próximos áudios. Se a transcrição escrever
          “bóbi”, cadastre também essa variante. Você confere os produtos na
          revisão antes de adicionar.
        </Subtitle>
        {entries === undefined ? (
          <Text style={{ marginTop: spacing.lg }}>Carregando…</Text>
        ) : entries.length === 0 ? (
          <Text style={{ marginTop: spacing.lg }}>
            Nenhum termo cadastrado.
          </Text>
        ) : (
          entries.map((entry) => (
            <View
              key={entry._id}
              style={{
                marginTop: spacing.md,
                padding: spacing.md,
                backgroundColor: colors.white,
                borderWidth: 1,
                borderColor: colors.line,
              }}
            >
              <Text
                style={{
                  fontFamily: "Figtree_600SemiBold",
                  fontSize: 17,
                  color: colors.ink,
                }}
              >
                {entry.alias} → {entry.product}
              </Text>
              <Button
                label="Editar"
                variant="ghost"
                disabled={saving}
                onPress={() => {
                  setId(entry._id);
                  setAlias(entry.alias);
                  setProduct(entry.product);
                }}
              />
              <Button
                label="Remover"
                variant="ghost"
                disabled={saving}
                onPress={() =>
                  Alert.alert(
                    "Remover termo",
                    `Remover “${entry.alias}” do dicionário?`,
                    [
                      { text: "Cancelar", style: "cancel" },
                      {
                        text: "Remover",
                        style: "destructive",
                        onPress: async () => {
                          try {
                            await remove({ id: entry._id });
                            if (id === entry._id) reset();
                          } catch {
                            Alert.alert(
                              "Dicionário",
                              "Não foi possível remover.",
                            );
                          }
                        },
                      },
                    ],
                  )
                }
              />
            </View>
          ))
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
