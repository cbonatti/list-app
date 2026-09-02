import { Authenticated, AuthLoading, Unauthenticated } from "convex/react";
import { Redirect } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { colors } from "../lib/theme";

export default function Index() {
  return (
    <>
      <AuthLoading>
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
      </AuthLoading>
      <Authenticated>
        <Redirect href="/(app)" />
      </Authenticated>
      <Unauthenticated>
        <Redirect href="/(auth)/sign-in" />
      </Unauthenticated>
    </>
  );
}
