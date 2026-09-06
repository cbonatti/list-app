import { useAuth } from "@clerk/expo";
import { Redirect } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { OfflineAccess } from "../components/offline-access";
import { colors } from "../lib/theme";

export default function Index() {
  const { isLoaded, isSignedIn } = useAuth();
  if (!isLoaded) {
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
        <OfflineAccess />
      </View>
    );
  }
  return <Redirect href={isSignedIn ? "/(app)" : "/(auth)/sign-in"} />;
}
