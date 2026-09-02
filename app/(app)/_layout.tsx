import { useMutation } from "convex/react";
import { Redirect, Stack } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { useConvexAuth } from "convex/react";
import { api } from "../../convex/_generated/api";
import { colors } from "../../lib/theme";

export default function AppLayout() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const ensureMe = useMutation(api.users.ensureMe);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated) {
      setReady(false);
      return;
    }
    let cancelled = false;
    ensureMe({})
      .then(() => {
        if (!cancelled) setReady(true);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setFailed(err instanceof Error ? err.message : "Falha no perfil");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [ensureMe, isAuthenticated]);

  if (isLoading) {
    return <Boot />;
  }
  if (!isAuthenticated) {
    return <Redirect href="/(auth)/sign-in" />;
  }
  if (failed) {
    return <Redirect href="/(auth)/sign-in" />;
  }
  if (!ready) {
    return <Boot />;
  }

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.paper },
        headerTintColor: colors.ink,
        headerTitleStyle: { fontFamily: "Figtree_600SemiBold" },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.paper },
      }}
    />
  );
}

function Boot() {
  return (
    <View
      style={{
        flex: 1,
        backgroundColor: colors.paper,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <ActivityIndicator color={colors.basil} />
    </View>
  );
}
