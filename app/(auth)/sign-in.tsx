import { useSignIn, useSignUp } from "@clerk/expo";
import { OfflineAccess } from "../../components/offline-access";
import { clearSnapshots } from "../../lib/snapshot";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView } from "react-native";
import { Button, Field, Screen, Subtitle, Title } from "../../components/ui";

export default function SignInScreen() {
  const [verifying, setVerifying] = useState(false);
  const [code, setCode] = useState("");
  const { signIn } = useSignIn();
  const { signUp } = useSignUp();
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit() {
    setError(null);
    setPending(true);
    try {
      if (verifying) {
        const result = await signUp.verifications.verifyEmailCode({ code });
        if (result.error) {
          setError(result.error.message);
          return;
        }
        if (signUp.status !== "complete") {
          setError(
            "Faltam informações para concluir o cadastro. Confira os campos exigidos na configuração da conta.",
          );
          return;
        }
        await clearSnapshots();
        const activation = await signUp.finalize();
        if (activation.error) setError(activation.error.message);
        return;
      }
      if (mode === "in") {
        const result = await signIn.password({
          emailAddress: email,
          password,
        });
        if (result.error) {
          setError(result.error.message);
          return;
        }
        if (signIn.status === "complete") {
          await clearSnapshots();
          const activation = await signIn.finalize();
          if (activation.error) setError(activation.error.message);
        } else {
          setError("Não deu para entrar. Confira o email e a senha.");
        }
      } else {
        const result = await signUp.password({
          emailAddress: email,
          password,
        });
        if (result.error) {
          setError(result.error.message);
          return;
        }
        if (signUp.status === "complete") {
          await clearSnapshots();
          const activation = await signUp.finalize();
          if (activation.error) setError(activation.error.message);
        } else {
          const verification = await signUp.verifications.sendEmailCode();
          if (verification.error) {
            setError(verification.error.message);
            return;
          }
          setVerifying(true);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não deu para autenticar.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Screen>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={{ paddingTop: 72, paddingBottom: 48 }}
          keyboardShouldPersistTaps="handled"
        >
          <Title>Lista</Title>
          <Subtitle>
            A compra da casa, no papel do mercado. Entre com o email da família.
          </Subtitle>
          {!verifying && (
            <>
              <Field
                label="Email"
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                value={email}
                onChangeText={setEmail}
              />
              <Field
                label="Senha"
                secureTextEntry
                value={password}
                onChangeText={setPassword}
              />
            </>
          )}
          {verifying && (
            <>
              <Subtitle>
                Enviamos um código para {email}. Digite-o para confirmar sua
                conta.
              </Subtitle>
              <Field
                label="Código de confirmação"
                value={code}
                onChangeText={setCode}
                keyboardType="number-pad"
                autoComplete="one-time-code"
              />
              <Button
                variant="ghost"
                label="Reenviar código"
                disabled={pending}
                onPress={async () => {
                  setPending(true);
                  try {
                    const result = await signUp.verifications.sendEmailCode();
                    setError(result.error?.message ?? null);
                  } catch {
                    setError("Não foi possível reenviar o código.");
                  } finally {
                    setPending(false);
                  }
                }}
              />
            </>
          )}
          {error ? <Subtitle>{error}</Subtitle> : null}
          <Button
            label={
              pending
                ? "Aguarde"
                : verifying
                  ? "Confirmar email"
                  : mode === "in"
                    ? "Entrar"
                    : "Criar conta"
            }
            onPress={onSubmit}
            disabled={
              pending || (verifying ? !code.trim() : !email || !password)
            }
          />
          <Button
            variant="ghost"
            label={mode === "in" ? "Ainda não tenho conta" : "Já tenho conta"}
            disabled={pending}
            onPress={() => {
              setMode(mode === "in" ? "up" : "in");
              setVerifying(false);
              setCode("");
              setError(null);
            }}
          />
          <OfflineAccess />
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}
