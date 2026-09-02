import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors, spacing } from "../lib/theme";

export function ItemRow({
  name,
  quantity,
  unit,
  checked,
  onToggle,
  onLongPress,
}: {
  name: string;
  quantity?: number;
  unit?: string;
  checked: boolean;
  onToggle: () => void;
  onLongPress?: () => void;
}) {
  const qty =
    quantity !== undefined
      ? `${quantity}${unit ? ` ${unit}` : ""}`
      : undefined;

  return (
    <Pressable
      onPress={onToggle}
      onLongPress={onLongPress}
      style={styles.row}
    >
      <View style={[styles.box, checked && styles.boxOn]}>
        {checked ? <Text style={styles.tick}>✓</Text> : null}
      </View>
      <Text style={[styles.name, checked && styles.nameOn]}>{name}</Text>
      {qty ? <Text style={styles.qty}>{qty}</Text> : null}
    </Pressable>
  );
}

export function AisleHeader({
  name,
  color,
}: {
  name: string;
  color?: string;
}) {
  return (
    <View style={styles.aisle}>
      <View
        style={[styles.stripe, { backgroundColor: color ?? colors.pencil }]}
      />
      <Text style={styles.aisleName}>{name}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.white,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
    gap: spacing.md,
  },
  box: {
    width: 22,
    height: 22,
    borderWidth: 1.5,
    borderColor: colors.basil,
    borderRadius: 2,
    alignItems: "center",
    justifyContent: "center",
  },
  boxOn: {
    backgroundColor: colors.basil,
  },
  tick: {
    color: colors.cream,
    fontSize: 13,
    fontFamily: "IBMPlexMono_500Medium",
  },
  name: {
    flex: 1,
    fontFamily: "Figtree_500Medium",
    fontSize: 17,
    color: colors.ink,
  },
  nameOn: {
    color: colors.pencil,
    textDecorationLine: "line-through",
  },
  qty: {
    fontFamily: "IBMPlexMono_500Medium",
    fontSize: 13,
    color: colors.pencil,
  },
  aisle: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm,
    paddingHorizontal: spacing.md,
    backgroundColor: colors.paper,
  },
  stripe: {
    width: 8,
    height: 18,
    borderRadius: 1,
  },
  aisleName: {
    fontFamily: "IBMPlexMono_500Medium",
    fontSize: 11,
    letterSpacing: 1.6,
    textTransform: "uppercase",
    color: colors.ink,
  },
});
