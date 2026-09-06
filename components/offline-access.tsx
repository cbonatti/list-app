import { useRouter } from "expo-router";
import { Button } from "./ui";

export function OfflineAccess() {
  const router = useRouter();
  return (
    <Button
      variant="ghost"
      label="Abrir listas salvas neste aparelho"
      onPress={() => router.push("/offline")}
    />
  );
}
