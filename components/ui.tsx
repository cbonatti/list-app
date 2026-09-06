import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type TextProps,
  Alert,
  type ViewStyle,
} from "react-native";
import { colors, spacing } from "../lib/theme";

export function Screen({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: ViewStyle;
}) {
  return <View style={[styles.screen, style]}>{children}</View>;
}

export function Body({ style, ...props }: TextProps) {
  return (
    <Text
      {...props}
      style={[
        {
          fontFamily: "Figtree_400Regular",
          fontSize: 16,
          lineHeight: 23,
          color: colors.ink,
        },
        style,
      ]}
    />
  );
}

export function Help({ message }: { message: string }) {
  return (
    <Button
      label="Como funciona"
      variant="link"
      compact
      onPress={() => Alert.alert("Como funciona", message)}
    />
  );
}

export function Title({ children }: { children: React.ReactNode }) {
  return <Text style={styles.title}>{children}</Text>;
}

export function Subtitle({ children }: { children: React.ReactNode }) {
  return <Text style={styles.subtitle}>{children}</Text>;
}

export function Field({ label, ...props }: TextInputProps & { label: string }) {
  return (
    <View style={styles.field}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.pencil}
        style={styles.input}
        {...props}
      />
    </View>
  );
}

export function Button({
  label,
  onPress,
  variant = "primary",
  disabled,
  compact = false,
}: {
  label: string;
  onPress: () => void;
  variant?: "primary" | "ghost" | "danger" | "link";
  compact?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        compact && styles.compact,
        variant === "primary" && styles.primary,
        variant === "ghost" && styles.ghost,
        variant === "danger" && styles.danger,
        pressed && styles.pressed,
        disabled && styles.disabled,
      ]}
    >
      <Text
        style={[
          styles.buttonText,
          variant === "ghost" && styles.ghostText,
          variant === "link" && { color: colors.basil },
          variant === "danger" && styles.dangerText,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.paper,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.lg,
  },
  title: {
    fontFamily: "Figtree_700Bold",
    fontSize: 32,
    lineHeight: 36,
    color: colors.ink,
    letterSpacing: -0.6,
  },
  subtitle: {
    fontFamily: "Figtree_400Regular",
    fontSize: 16,
    lineHeight: 22,
    color: colors.pencil,
    marginTop: spacing.sm,
  },
  field: {
    marginTop: spacing.md,
  },
  label: {
    fontFamily: "Figtree_600SemiBold",
    fontSize: 14,
    color: colors.pencil,
    marginBottom: spacing.xs,
  },
  input: {
    backgroundColor: colors.white,
    borderColor: colors.line,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    fontFamily: "Figtree_400Regular",
    fontSize: 17,
    color: colors.ink,
  },
  button: {
    marginTop: spacing.md,
    paddingVertical: 14,
    alignItems: "center",
    borderRadius: 10,
  },
  compact: {
    marginTop: 0,
    minHeight: 44,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  primary: {
    backgroundColor: colors.basil,
  },
  ghost: {
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: colors.line,
  },
  danger: {
    backgroundColor: "transparent",
    borderWidth: 1,
    borderColor: colors.tomato,
  },
  pressed: {
    opacity: 0.82,
  },
  disabled: {
    opacity: 0.45,
  },
  buttonText: {
    fontFamily: "Figtree_600SemiBold",
    fontSize: 16,
    color: colors.cream,
  },
  ghostText: {
    color: colors.ink,
  },
  dangerText: {
    color: colors.tomato,
  },
});
