import { useMutation, useQuery } from "convex/react";
import { Stack } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import { useRef, useState } from "react";
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  View,
} from "react-native";
import {
  Body as Text,
  Help,
  Button,
  Field,
  Subtitle,
  Title,
} from "../../components/ui";
import { api } from "../../convex/_generated/api";
import { Id } from "../../convex/_generated/dataModel";
import { colors, spacing } from "../../lib/theme";

export default function DictionaryScreen() {
  const scroll = useRef<ScrollView>(null);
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
        ref={scroll}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: spacing.lg, paddingBottom: 48 }}
      >
        <Title>Do seu jeito de falar</Title>
        <Subtitle>Seus apelidos viram produtos na lista.</Subtitle>
        <Help message="Cadastre, por exemplo, Bob → Leite fermentado. Os termos valem para novos áudios nas suas listas, inclusive os gravados por outra pessoa. Se a transcrição escrever outra variante, cadastre essa variante também. Confira os produtos na revisão antes de adicionar." />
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
                marginTop: spacing.sm,
                padding: spacing.md,
                backgroundColor: colors.white,
                borderRadius: 12,
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
              }}
            >
              <View style={{ flex: 1 }}>
                <Text
                  style={{ fontFamily: "Figtree_600SemiBold", fontSize: 17 }}
                >
                  {entry.alias}
                </Text>
                <Text style={{ color: colors.pencil, fontSize: 15 }}>
                  → {entry.product}
                </Text>
              </View>
              <Button
                label="Opções"
                variant="link"
                compact
                disabled={saving}
                onPress={() =>
                  Alert.alert(entry.alias, entry.product, [
                    { text: "Cancelar", style: "cancel" },
                    {
                      text: "Editar",
                      onPress: () => {
                        setId(entry._id);
                        setAlias(entry.alias);
                        setProduct(entry.product);
                        scroll.current?.scrollTo({ y: 0, animated: true });
                      },
                    },
                    {
                      text: "Remover",
                      style: "destructive",
                      onPress: () =>
                        Alert.alert(
                          "Remover termo",
                          `Remover “${entry.alias}”?`,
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
                        ),
                    },
                  ])
                }
              />
            </View>
          ))
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
