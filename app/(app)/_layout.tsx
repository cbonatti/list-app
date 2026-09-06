import { useAuth } from "@clerk/expo";
import { OfflineAccess } from "../../components/offline-access";
import { setCacheAccount } from "../../lib/snapshot";
import { Text } from "react-native";
import { Button } from "../../components/ui";
import { useMutation } from "convex/react";
import { Redirect, Stack } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, View } from "react-native";
import { useConvexAuth } from "convex/react";
import { api } from "../../convex/_generated/api";
import { colors } from "../../lib/theme";

export default function AppLayout() {
  const { userId, isLoaded, isSignedIn } = useAuth();
  const [retry, setRetry] = useState(0);
  const { isAuthenticated, isLoading } = useConvexAuth();
  const ensureMe = useMutation(api.users.ensureMe);
  const [readyFor, setReadyFor] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated || !userId) {
      setReadyFor(null);
      return;
    }
    setFailed(null);
    setReadyFor(null);
    let cancelled = false;
    ensureMe({})
      .then(async () => {
        if (!cancelled && userId) await setCacheAccount(userId);
        if (!cancelled) setReadyFor(userId);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setFailed(err instanceof Error ? err.message : "Falha no perfil");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [ensureMe, isAuthenticated, userId, retry]);

  if (!isLoaded) return <Boot />;
  if (!isSignedIn) {
    return <Redirect href="/(auth)/sign-in" />;
  }
  if (isLoading || !isAuthenticated) return <Boot />;
  if (failed) {
    return (
      <View style={{ flex: 1, justifyContent: "center", padding: 24 }}>
        <Text>Não foi possível abrir sua conta.</Text>
        <Button
          label="Tentar novamente"
          onPress={() => setRetry((value) => value + 1)}
        />
        <OfflineAccess />
      </View>
    );
  }
  if (!userId || readyFor !== userId) {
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
      <Text style={{ marginTop: 12, color: colors.ink }}>
        Conectando sua conta…
      </Text>
      <OfflineAccess />
    </View>
  );
}
