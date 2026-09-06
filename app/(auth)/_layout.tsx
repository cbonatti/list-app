import { useAuth } from "@clerk/expo";
import { Redirect, Stack } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { OfflineAccess } from "../../components/offline-access";
import { colors } from "../../lib/theme";

export default function AuthLayout() {
  const { isLoaded, isSignedIn } = useAuth();
  if (!isLoaded) {
    return (
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          alignItems: "center",
          backgroundColor: colors.paper,
        }}
      >
        <ActivityIndicator color={colors.basil} />
        <OfflineAccess />
      </View>
    );
  }
  // Clerk activates the session before Convex finishes validating its token.
  // Observe that session here so the login screen cannot remain open after success.
  if (isSignedIn) return <Redirect href="/(app)" />;
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.paper },
      }}
    />
  );
}
