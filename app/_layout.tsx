import { ClerkProvider, useAuth } from "@clerk/expo";
import { tokenCache } from "@clerk/expo/token-cache";
import {
  Figtree_400Regular,
  Figtree_500Medium,
  Figtree_600SemiBold,
  Figtree_700Bold,
  useFonts as useFigtree,
} from "@expo-google-fonts/figtree";
import {
  IBMPlexMono_500Medium,
  useFonts as useMono,
} from "@expo-google-fonts/ibm-plex-mono";
import { ConvexReactClient } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { Slot } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { StatusBar } from "expo-status-bar";
import { StyleSheet, Text, View } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { colors } from "../lib/theme";

SplashScreen.preventAutoHideAsync().catch(() => undefined);

const clerkKey = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY;
const convexUrl = process.env.EXPO_PUBLIC_CONVEX_URL;
const convex = convexUrl ? new ConvexReactClient(convexUrl) : null;

export default function RootLayout() {
  const [figtreeLoaded] = useFigtree({
    Figtree_400Regular,
    Figtree_500Medium,
    Figtree_600SemiBold,
    Figtree_700Bold,
  });
  const [monoLoaded] = useMono({ IBMPlexMono_500Medium });
  const fontsLoaded = figtreeLoaded && monoLoaded;

  useEffect(() => {
    if (fontsLoaded) SplashScreen.hideAsync().catch(() => undefined);
  }, [fontsLoaded]);

  if (!fontsLoaded) return null;

  if (!clerkKey || !convexUrl || !convex) {
    return (
      <View style={styles.setup}>
        <StatusBar style="dark" />
        <Text style={styles.setupTitle}>Falta configurar o ambiente</Text>
        <Text style={styles.setupBody}>
          Copie .env.example para .env e preencha a publishable key do Clerk e
          a URL do Convex. No Convex, rode npx convex dev e coloque
          CLERK_JWT_ISSUER_DOMAIN no dashboard.
        </Text>
      </View>
    );
  }

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ClerkProvider publishableKey={clerkKey} tokenCache={tokenCache}>
        <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
          <StatusBar style="dark" />
          <Slot />
        </ConvexProviderWithClerk>
      </ClerkProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  setup: {
    flex: 1,
    backgroundColor: colors.paper,
    padding: 28,
    justifyContent: "center",
  },
  setupTitle: {
    fontFamily: "Figtree_700Bold",
    fontSize: 28,
    color: colors.ink,
    marginBottom: 12,
  },
  setupBody: {
    fontFamily: "Figtree_400Regular",
    fontSize: 16,
    lineHeight: 24,
    color: colors.pencil,
  },
});
