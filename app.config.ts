import type { ConfigContext, ExpoConfig } from "expo/config";

export default ({ config }: ConfigContext): ExpoConfig => {
  const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
  if (
    projectId &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
      projectId,
    )
  ) {
    throw new Error(
      "EXPO_PUBLIC_EAS_PROJECT_ID deve ser o UUID do projeto EAS.",
    );
  }
  return {
    ...config,
    name: config.name ?? "Lista",
    slug: config.slug ?? "lista",
    runtimeVersion: { policy: "appVersion" },
    plugins: [...(config.plugins ?? []), "expo-dev-client", "expo-updates"],
    updates: projectId
      ? { url: `https://u.expo.dev/${projectId}` }
      : { enabled: false },
    extra: { ...config.extra, ...(projectId ? { eas: { projectId } } : {}) },
  };
};
