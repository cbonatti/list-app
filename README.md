# Lista

App de lista de compras para família. Expo + Clerk + Convex. Entrega atual: APK Android. iOS só no Simulator.

Plano completo: [plano-app-lista-compras.md](./plano-app-lista-compras.md).

## Rodar

```bash
cp .env.example .env
npx convex dev
npx expo start
```

No Convex dashboard, crie `CLERK_JWT_ISSUER_DOMAIN` com a Frontend API URL do Clerk (`https://verb-noun-00.clerk.accounts.dev`).

No Clerk, ative a integração Convex e o JWT template `convex`.

No `.env` local:

- `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY`
- `EXPO_PUBLIC_CONVEX_URL` (o `npx convex dev` escreve isso)

Não commite `.env`, keystore nem chaves de Azure/LLM.

## Contas

Clerk e Convex precisam existir antes do primeiro login. Sem as duas variáveis, o app mostra a tela de configuração.

## Git

Repo público. Segredo fica no dashboard, não no código.
