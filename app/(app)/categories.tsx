import { useMutation, useQuery } from "convex/react";
import { Stack } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, ScrollView, View } from "react-native";
import { Button, Field, Subtitle, Title } from "../../components/ui";
import { api } from "../../convex/_generated/api";
import { Doc } from "../../convex/_generated/dataModel";
import { colors, spacing } from "../../lib/theme";

export default function CategoriesScreen() {
  const categories = useQuery(api.categories.listMine);
  const create = useMutation(api.categories.create);
  const reorder = useMutation(api.categories.reorder);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  async function add() {
    setBusy(true);
    try {
      await create({ name });
      setName("");
    } catch (err) {
      Alert.alert(
        "Categoria",
        err instanceof Error ? err.message : "Não foi possível criar.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function move(index: number, offset: number) {
    if (!categories) return;
    const ids = categories.map((c) => c._id);
    const target = index + offset;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target], ids[index]];
    try {
      await reorder({ categoryIds: ids });
    } catch {
      Alert.alert("Categorias", "Não foi possível mudar a ordem.");
    }
  }
  return (
    <ScrollView
      style={{ backgroundColor: colors.paper }}
      contentContainerStyle={{ padding: spacing.lg, paddingBottom: 48 }}
      keyboardShouldPersistTaps="handled"
    >
      <Stack.Screen options={{ title: "Categorias" }} />
      <Title>Suas categorias</Title>
      <Subtitle>
        Este catálogo organiza todas as listas que você criou. Quem participa
        usa as mesmas categorias.
      </Subtitle>
      <Field label="Nova categoria" value={name} onChangeText={setName} />
      <Button
        label="Criar categoria"
        onPress={add}
        disabled={busy || !name.trim()}
      />
      {categories?.map((category, index) => (
        <CategoryEditor
          key={category._id}
          category={category}
          first={index === 0}
          last={index === categories.length - 1}
          move={(offset) => move(index, offset)}
        />
      ))}
    </ScrollView>
  );
}
function CategoryEditor({
  category,
  first,
  last,
  move,
}: {
  category: Doc<"categories">;
  first: boolean;
  last: boolean;
  move: (offset: number) => void;
}) {
  const rename = useMutation(api.categories.rename);
  const remove = useMutation(api.categories.remove);
  const [name, setName] = useState(category.name);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setName(category.name);
  }, [category.name]);
  async function save() {
    setBusy(true);
    try {
      await rename({ categoryId: category._id, name });
    } catch {
      Alert.alert("Categoria", "Não foi possível salvar.");
    } finally {
      setBusy(false);
    }
  }
  function onRemove() {
    Alert.alert(
      "Apagar categoria",
      `Os itens de ${category.name} serão movidos para a categoria de fallback.`,
      [
        { text: "Cancelar", style: "cancel" },
        {
          text: "Apagar",
          style: "destructive",
          onPress: () =>
            remove({ categoryId: category._id }).catch(() =>
              Alert.alert("Categoria", "Não foi possível apagar."),
            ),
        },
      ],
    );
  }
  return (
    <View
      style={{
        marginTop: spacing.lg,
        borderTopWidth: 2,
        borderColor: category.color ?? colors.line,
      }}
    >
      <Field
        label={category.isFallback ? "Categoria de fallback" : "Nome"}
        value={name}
        onChangeText={setName}
      />
      <Button
        label="Salvar nome"
        onPress={save}
        disabled={busy || !name.trim() || name.trim() === category.name}
      />
      <View style={{ flexDirection: "row", gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Button
            variant="ghost"
            label="Subir"
            onPress={() => move(-1)}
            disabled={first}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button
            variant="ghost"
            label="Descer"
            onPress={() => move(1)}
            disabled={last}
          />
        </View>
      </View>
      {!category.isFallback && (
        <Button variant="danger" label="Apagar categoria" onPress={onRemove} />
      )}
    </View>
  );
}
