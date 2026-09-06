# Plano Técnico — App de Lista de Compras por Voz

**Versão:** 1.6
**Distribuição:** APK Android para a família. iOS só no Simulator, pra desenvolver. Sem conta Apple, sem TestFlight, sem loja.

### Situação da implementação em 06/09/2026

- Fases 1, 2 e 3 implementadas: listas, itens, categorias, offline, voz com revisão e compartilhamento por email.
- Fase 4 implementada: hints, categorias e itens reordenáveis, repetição de listas, histórico com restauração, sugestões de frequentes e Grok opcional.
- Extras implementados: dicionário de apelidos por dono, nome com data, formulário manual recolhido, correções de login, upload e arquivamento.
- Limpeza de uploads órfãos com mais de 24 horas a cada seis horas, em lotes de 100. Áudios vinculados a intakes seguem seu ciclo de processamento e expiração.
- Validação automatizada: 56 testes e TypeScript passaram. Validação completa com duas contas, serviços reais, microfone e offline continua pendente.
- APK local ARM64 de validação gerado, com bundle embutido e assinatura verificada. Usa assinatura de debug e backend de desenvolvimento. Distribuição EAS e atualizações OTA aguardam login e vínculo à conta Expo.

A configuração atual do recurso Azure mostrado pelo usuário é `eastus`. O usuário confirmou Free F0 nesse recurso. A implementação agora usa a API REST de áudios curtos, compatível com F0, com limite de 59 segundos no app e WAV PCM mono a 16 kHz. Não é necessário mudar o recurso para S0. Veja os passos operacionais no README.

### Decisões fechadas nesta versão

- A categoria mora no **usuário que criou a lista**. Quem entra depois vê a lista como o dono montou, inclusive agrupamento e cores. Só o dono edita o catálogo.
- Check de item comprado é **local no celular de quem está no mercado**. Não replica para os outros.
- LLM: **Gemini Flash** no caminho feliz, **GPT-4o-mini** se o Gemini falhar. **Grok (xAI)** fica atrás da mesma interface, ligado por env, sem ser o padrão.
- Desenvolvimento no Simulator iOS e emulador/aparelho Android. Entrega: **só APK Android**. Conta Apple fica pra depois.
- Provisionamento o mais simples possível: upsert no primeiro request autenticado. Sem webhook, sem Resend, sem deep link.
- Ligação entre pessoas: **adicionar o email** na lista de permissões. Quem entrar com esse email vê as listas de quem o adicionou. Sem link de WhatsApp.
- Snapshot de leitura no aparelho, fase 1. Sem sinal, a entrada “Abrir listas salvas neste aparelho” permite leitura e checks sem autenticação online.
- Repo pode ser **público**. Chaves nunca entram no git.

---

## 1. Decisões de arquitetura

| Camada | Escolha | Por quê |
|---|---|---|
| App | **React Native + Expo (dev client)** | Um codebase. Roda no Simulator iOS e no Android. Build de entrega só Android por enquanto. Clerk tem SDK maduro (`@clerk/clerk-expo`). |
| Backend | **Convex (free tier)** | Banco + actions + storage sem servidor pra operar. Guarda as chaves de Azure/LLM. Lista compartilhada sincroniza **itens**, não checks. |
| Auth | **Clerk** | Requisito. JWT template `convex`. |
| STT | **Azure AI Speech — REST para áudios curtos** | F0, 5 horas mensais e uma requisição por vez. Região configurável; recurso atual em `eastus`. |
| LLM | **Gemini Flash**, fallback **GPT-4o-mini** | Structured output, barato, pt-BR ok. Uma chamada por áudio. Grok (xAI) é plug opcional. |
| Áudio | `expo-audio` | WAV PCM mono, 16 kHz, 16 bits. Android grava AAC e converte com módulo local; iOS grava WAV diretamente. |
| Check | **AsyncStorage no aparelho** | Quem vai ao mercado marca local. Os outros não precisam ver. |

### Por que não as alternativas

- **Render free tier:** hiberna após 15 min, cold start de 30–60s. O primeiro áudio do dia pareceria travado.
- **Fly.io / Railway:** não têm tier gratuito real para contas novas.
- **Cloudflare Workers + D1:** plano B se lock-in no Convex for inaceitável. Ficou mais palatável agora que check não é realtime, mas Convex ainda evita operar servidor e encaixa Clerk+storage+actions num lugar só.
- **Transcrição on-device:** dois caminhos, superfície de bug dobrada. Não.

---

## 2. Fluxo principal

```
[App] grava até 59s e prepara WAV PCM mono, 16 kHz, 16 bits (~1,9 MB)
   │
   ├─> mutation generateUploadUrl({listId})
   ├─> POST do arquivo para o Convex Storage  → storageId
   └─> mutation startIntake({ listId, storageId })
          └─ agenda internal.audio.runProcessing na mesma transação
          │
          ├─ 1. Azure REST para áudios curtos  → transcript
          ├─ 2. LLM: extrai itens, quantidade, unidade e categoria
          │        categorias = catálogo do dono da lista
          └─ 3. grava intake {transcript, draftItems, status: "done"}
                        │
[App] query reativa mostra a tela de revisão automaticamente
   │
   └─> mutation commitItems() → itens gravados na lista
```

Check **não entra nesse fluxo**. Depois que a lista está no celular, marcar comprado é estado local.

**A tela de revisão é obrigatória.** Transcrição e classificação vão errar. Revisar antes de gravar transforma erro de IA em edição curta.

---

## 3. Schema (`convex/schema.ts`)

```ts
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  users: defineTable({
    clerkId: v.string(),
    email: v.optional(v.string()),       // sempre lowercase
    emailVerified: v.optional(v.boolean()),
    displayName: v.optional(v.string()),
  }).index("by_clerk_id", ["clerkId"])
    .index("by_email", ["email"]),

  // Catálogo do dono. Listas compartilhadas leem as categorias de lists.ownerId.
  categories: defineTable({
    userId: v.id("users"),
    name: v.string(),
    icon: v.optional(v.string()),
    color: v.optional(v.string()),
    sortOrder: v.number(),
    isFallback: v.boolean(),        // "Outros"
  }).index("by_user", ["userId"]),

  lists: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    archivedAt: v.optional(v.number()),
  }).index("by_owner", ["ownerId"]),

  items: defineTable({
    listId: v.id("lists"),
    name: v.string(),
    quantity: v.optional(v.number()),
    unit: v.optional(v.string()),
    categoryId: v.optional(v.id("categories")),
    addedBy: v.id("users"),
    source: v.union(v.literal("voice"), v.literal("manual")),
    sortOrder: v.number(),
  }).index("by_list", ["listId"]),

  // A adiciona o email de B. B vê todas as listas ativas de A.
  // Não é recíproco: se A também quiser ver as listas de B, B adiciona o email de A.
  links: defineTable({
    fromId: v.id("users"),               // quem concedeu
    email: v.string(),                   // lowercase
    toId: v.optional(v.id("users")),     // preenchido no ensureMe ou se a conta já existe
    createdAt: v.number(),
  }).index("by_from", ["fromId"])
    .index("by_email", ["email"])
    .index("by_to", ["toId"])
    .index("by_from_email", ["fromId", "email"]),

  speechSlots: defineTable({
    name: v.string(),
    intakeId: v.id("intakes"),
    attempt: v.number(),
    expiresAt: v.number(),
  }).index("by_name", ["name"]),

  intakes: defineTable({
    listId: v.id("lists"),
    userId: v.id("users"),
    storageId: v.id("_storage"),
    transcript: v.optional(v.string()),
    draftItems: v.optional(v.array(v.object({
      raw: v.string(),
      name: v.string(),
      quantity: v.optional(v.number()),
      unit: v.optional(v.string()),
      categoryId: v.optional(v.id("categories")),
      confidence: v.optional(v.number()),
      resolvedBy: v.union(
        v.literal("llm"),
        v.literal("fallback"),
      ),
    }))),
    status: v.union(
      v.literal("transcribing"),
      v.literal("classifying"),
      v.literal("done"),
      v.literal("failed"),
    ),
    error: v.optional(v.string()),
    committedAt: v.optional(v.number()),
    attempt: v.optional(v.number()),
    running: v.optional(v.boolean()),
    processingUntil: v.optional(v.number()),
  }).index("by_list", ["listId"])
    .index("by_storage", ["storageId"]),

  // Correções da taxonomia do dono. Editor que recategoriza na revisão
  // grava no userId do owner, não na própria conta.
  categoryHints: defineTable({
    userId: v.id("users"),          // sempre o owner da lista
    normalizedName: v.string(),
    categoryId: v.id("categories"),
  }).index("by_user_name", ["userId", "normalizedName"]),
});
```

Check **não tem tabela**. No app: `AsyncStorage` chave `checks:{listId}` → `{ [itemId]: true }`. Fecha o app no mercado, reabre, os ticks continuam naquele aparelho. Outro celular da família vê a lista crua.

Snapshot de leitura: `AsyncStorage` chave `offline-lists:v2`, com a conta e um mapa de listas contendo itens e categorias do dono. A tela offline lê esse cache sem esperar Clerk/Convex. Sair ou trocar de conta remove os snapshots. Check e snapshot são locais. Não sobem pro servidor.

### Categorias

Seed no `ensureMe` do dono, uma vez, se ele ainda não tiver catálogo:

Quitanda · Frios e Laticínios · Padaria · Carnes · Mercearia · Bebidas · Limpeza · Higiene · **Outros** (`isFallback: true`)

Regras:

1. Query de lista compartilhada carrega `categories` por `list.ownerId`, nunca pelo usuário logado.
2. LLM recebe só esse catálogo.
3. Só o owner cria, renomeia, reordena ou apaga categoria.
4. Editor escolhe categoria de um item entre as do dono. Não inventa categoria nova.

Unidade continua string. No prompt da LLM: preferir `un`, `kg`, `g`, `L`, `ml`, `bandeja`, `dúzia`. Se vier `quilo` / `quilos`, normalizar para `kg` na validação.

Item repetido na voz: **sempre cria linha nova**. A tela de revisão apaga ou junta na mão. Sem merge automático no MVP.

---

## 4. Auth — Clerk + Convex

**`convex/auth.config.ts`**

```ts
export default {
  providers: [
    {
      domain: process.env.CLERK_JWT_ISSUER_DOMAIN,
      applicationID: "convex",
    },
  ],
};
```

No Clerk: JWT template `convex`. No app: `ClerkProvider` + `ConvexProviderWithClerk`.

**Sem webhook.** Depois do login, o app chama uma mutation `ensureMe` uma vez.

```ts
// convex/users.ts
export const ensureMe = mutation({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new Error("Não autenticado");

    const existing = await ctx.db
      .query("users")
      .withIndex("by_clerk_id", q => q.eq("clerkId", identity.subject))
      .unique();

    if (existing) {
      await ctx.db.patch(existing._id, {
        email: identity.email?.toLowerCase(),
        displayName: identity.name,
      });
      await claimLinks(ctx, existing._id, identity.email);
      return existing._id;
    }

    const userId = await ctx.db.insert("users", {
      clerkId: identity.subject,
      email: identity.email?.toLowerCase(),
      displayName: identity.name,
    });
    await seedDefaultCategories(ctx, userId);
    await claimLinks(ctx, userId, identity.email);
    return userId;
  },
});
```

`requireUser` só lê. Se não achar perfil, o app dispara `ensureMe` de novo. Queries não escrevem.

```ts
export async function requireUser(ctx: QueryCtx | MutationCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw new Error("Não autenticado");

  const user = await ctx.db
    .query("users")
    .withIndex("by_clerk_id", q => q.eq("clerkId", identity.subject))
    .unique();

  if (!user) throw new Error("Chame ensureMe primeiro");
  return user;
}
```

`claimLinks` percorre `links` pelo email verificado (lowercase) e preenche `toId` onde ainda está vazio. `ensureMe` também remove vínculos quando o email muda ou deixa de ser verificado. O JWT deve incluir `email_verified` booleano; os exemplos de autenticação abaixo são conceituais, e `convex/users.ts` contém a implementação completa. É o que transforma “email na lista de permissões” em acesso de verdade, sem webhook.

```ts
export type Role = "owner" | "editor";

export async function requireListAccess(
  ctx: QueryCtx | MutationCtx,
  listId: Id<"lists">,
  minimum: Role = "editor",
): Promise<{ user: Doc<"users">; role: Role }> {
  const user = await requireUser(ctx);
  const list = await ctx.db.get(listId);
  if (!list) throw new Error("Lista não encontrada");

  if (list.ownerId === user._id) return { user, role: "owner" };

  const link = await ctx.db
    .query("links")
    .withIndex("by_to", q => q.eq("toId", user._id))
    .filter(q => q.eq(q.field("fromId"), list.ownerId))
    .first();

  if (!link) throw new Error("Sem permissão");
  if (minimum === "owner") throw new Error("Sem permissão");
  return { user, role: "editor" };
}
```

Para a home, duas queries: listas em que `ownerId === me`, e listas cujo dono me tem em `links.by_to`. Sem `viewer` no MVP. Ligado = editor nas listas dessa pessoa.

**O Clerk é a fonte de verdade da identidade.** Não replique senha nem sessão. Sair do círculo: o dono apaga o email da lista de permissões. Não precisa webhook de `user.deleted` no MVP.

---

## 5. Action de processamento de áudio

A implementação está em `convex/audio.ts`.

1. `generateUploadUrl({listId})` verifica acesso à lista e a flag de voz.
2. O app envia o arquivo ao storage e chama `startIntake({listId, storageId})`.
3. `startIntake` cria o intake, agenda `runProcessing` e um timeout de três minutos na mesma transação.
4. O worker interno adquire a tentativa, revalida acesso e espera uma vaga global `speechSlots` antes de transcrever na Azure, com timeout de 90 segundos.
5. Ao salvar a transcrição, apaga o áudio. Em seguida classifica com Gemini→GPT e atualiza a revisão.
6. `processAudio({intakeId})` é uma mutation autenticada de retry. Reutiliza o transcript quando disponível; chamadas concorrentes não iniciam outra tentativa ativa.
7. Descartar impede atualizações atrasadas e apaga o blob. Áudios que falham antes da transcrição expiram após 24 horas.

### Pontos de atenção

- **Endpoint:** `/speech/recognition/conversation/cognitiveservices/v1?language=pt-BR&format=simple&profanity=raw`. WAV binário no corpo, sem multipart. Em domínio próprio Azure, o caminho começa com `/stt/speech/`.
- **Idempotência:** `startIntake` busca por `storageId`, confere lista/autor e reusa o registro. Número de tentativa e trava transacional impedem processamento concorrente e resultados atrasados.
- **Tier:** Free F0, 5 horas mensais, uma chamada simultânea. O app serializa suas transcrições. O outro projeto compartilha a franquia e pode provocar 429, tratado com mensagem clara e entrada manual.
- **Phrase list:** indisponível nessa API. A revisão continua obrigatória para corrigir termos reconhecidos incorretamente.
- **Duração:** teto de 59 segundos no app, com margem para os 60 segundos da API. O servidor verifica a duração pelos bytes PCM.
- **Áudio:** apagar o blob depois da transcrição. A voz da família não precisa ficar no storage.

---

## 6. Classificação via LLM

O transcript vai numa única chamada. A LLM separa itens, extrai quantidade/unidade e escolhe categoria **do dono da lista**.

Antes da LLM, o dicionário `productAliases` do dono substitui apelidos por nomes de produtos, respeitando palavras inteiras. A extração de itens e quantidades continua com a LLM. A transcrição original é preservada.

### Provedores

Uma função `completeJson(schema, messages)` atrás de `process.env.LLM_PROVIDER`.

| Provedor | Modelo | Papel |
|---|---|---|
| **Gemini** | Flash (versão estável no momento do código) | Padrão. Structured output nativo, barato, pt-BR ok. Free tier costuma bastar pra família. |
| **GPT** | `gpt-4o-mini` | Fallback automático se Gemini falhar (timeout, 429, JSON inválido). Structured output maduro. |
| **Grok** | modelo mini/fast da xAI | Opcional. Mesma interface. Liga com `LLM_PROVIDER=grok`. Não é o padrão: mais caro, structured output menos batido neste tipo de extração. |

Não é Groq (inferência). É Grok da xAI.

Caminho da action: tenta Gemini → se quebrar, GPT-4o-mini → se os dois quebrarem, fallback de transcript cru (abaixo). Grok só entra se a env pedir.

Use `temperature: 0` e o JSON schema do provedor, não “responda só JSON” no texto.

### Extração após aplicar os apelidos

| Fala | O que a LLM entende |
|---|---|
| "meia dúzia de ovos" | quantidade 6, unidade `un` |
| "duas bandejas de morango" | quantidade 2, unidade `bandeja` |
| "um pé de alface" | quantidade 1, unidade `un`, Quitanda |
| "um Ninho" | Leite em pó, Mercearia |
| "pó de café, aquele forte" | Café, Mercearia — ignora o comentário |
| "aquele detergente de coco" | Detergente, Limpeza |
| "pão, leite e ovos" | 3 itens separados |

### Prompt

- Só pode escolher entre os `categoryId` do **dono**.
- Sem certeza → fallback `isFallback: true`.
- Separa itens compostos.
- Converte quantidade em palavra para número.
- Nome no singular capitalizado, sem quantidade embutida.
- Descarta hesitações.
- Unidades no conjunto curto acima.

Passe categorias do owner (id + nome) e os `categoryHints` do owner.

### Saída esperada

```json
{
  "items": [
    {
      "raw": "dois quilos de tomate italiano",
      "name": "Tomate italiano",
      "quantity": 2,
      "unit": "kg",
      "categoryId": "j57xa...",
      "confidence": 0.94
    }
  ]
}
```

### Validação obrigatória

1. JSON não parseia → tenta o outro provedor. Os dois falham → intake `failed` com transcript.
2. `categoryId` fora da lista do dono → força fallback, `resolvedBy: "fallback"`.
3. `quantity` negativa, zero ou > 999 → descarta o campo.
4. `items` vazio com transcript → `failed`.
5. Unidade `quilo`/`quilos`/`Kg` → `kg`.

### Aprendizado (`categoryHints`)

Na revisão, se alguém (dono ou editor) troca a categoria, grave no `userId` do **owner**. Próximas chamadas injetam:

```
Correções anteriores desta lista (respeite-as):
- "requeijão" → Frios e Laticínios
- "papel toalha" → Limpeza
```

A casa aprende no catálogo de quem criou a lista.

### Fallback quando a LLM falha

Se a classificação falhar e o transcript existir, a revisão mostra o texto e um botão de adicionar por linha. O usuário categoriza na mão. O áudio não se perde.

---

## 7. Ligação entre usuários

Não tem link, não tem WhatsApp, não tem Resend. Cada um tem uma **lista de permissões**: emails que podem ver as listas dele.

Fluxo:

1. Ana abre Permissões e adiciona `bruno@email.com`.
2. Se o Bruno já tem conta com esse email, `toId` preenche na hora. Se não, a linha fica pendente.
3. Bruno instala o APK, entra no Clerk com o mesmo email. `ensureMe` chama `claimLinks` e preenche o `toId`.
4. Na home do Bruno aparecem as listas ativas da Ana, agrupadas como “listas da Ana”. Categorias continuam sendo as dela.

Não é recíproco. Ana não vê as listas do Bruno até ele adicionar o email dela. Para um casal, os dois se adicionam. É uma linha cada. Sem grupo-família, sem convite por lista.

Regras:

- Email em lowercase, trim. Não adiciona o próprio.
- Duplicata `fromId` + email é no-op.
- Apagar da lista de permissões remove o acesso no servidor na hora. Cópias offline são removidas quando a home sincroniza novamente.
- Ligado = editor em **todas** as listas ativas de quem concedeu. Sem papel viewer, sem share por lista isolada.
- O app não manda email. Ana fala com o Bruno do jeito que já fala. O Clerk só precisa do mesmo endereço.

### Permissões

`requireListAccess` em todo endpoint de servidor.

| Ação | owner | ligado (editor) |
|---|:-:|:-:|
| Ver lista (itens + categorias do dono) | ✅ | ✅ |
| Marcar item comprado | local no aparelho | local no aparelho |
| Adicionar / editar item | ✅ | ✅ |
| Enviar áudio | ✅ | ✅ |
| Deletar item | ✅ | ✅ |
| Editar categorias | ✅ | ❌ |
| Gerenciar permissões (emails) | ✅ | ❌ |
| Deletar lista | ✅ | ❌ |

### Sincronização

Convex reativo enquanto a lista está sendo montada: Ana adiciona leite, Bruno vê o item. Check continua só no celular de quem está no mercado.

---

## 8. Offline

Fase 1, não polimento.

- **Check:** `AsyncStorage` `checks:{listId}`. Funciona sem rede.
- **Snapshot de leitura:** `AsyncStorage` `offline-lists:v2`, separado por conta. Grava itens e categorias após cada query boa. A entrada offline fica disponível no login, na inicialização e na home, sem depender de uma mutation de provisionamento.
- **Escrita nova no corredor:** sem sinal, espera a fila do cliente Convex ou falha até a rede voltar. Não é o fluxo principal. Sem sync offline de mutation no MVP.

---

## 9. Fases

### Fase 1 — Base
`ensureMe` + seed, CRUD de categorias do dono, criar/renomear/arquivar lista, item manual, check local, snapshot de leitura, agrupamento pelas categorias do dono. Sem voz. Dev no Simulator iOS e no Android. EAS build só do APK.

### Fase 2 — Voz
Microfone, gravação, upload, Azure, classify Gemini→GPT, revisão editável, loading/erro, fallback de transcript cru. Flag pra desligar.

### Fase 3 — Ligação
Tela de permissões (adicionar/remover email), `claimLinks` no `ensureMe`, home com “minhas listas” e “listas de X”. Sem deep link.

### Fase 4 — Polimento
Implementado: `categoryHints`, reordenação de categorias e de itens dentro da categoria, repetição de listas ativas ou arquivadas, histórico privado do dono com consulta e restauração, sugestões de frequentes e Grok opcional.

Repetir cria novos IDs de lista e itens, sem copiar marcações locais. Restaurar mantém os IDs e as marcações daquele aparelho. Frequentes contam presença em listas distintas entre as últimas 20 listas do dono, com até 300 itens por lista, exigem duas ocorrências e excluem produtos já presentes na lista atual. Até oito sugestões aparecem ao abrir o formulário manual.

---

## 10. Distribuição

Conta Apple **fora deste momento**. Desenvolvimento iOS no Simulator (`npx expo start`, depois `i`). Entrega da família: APK Android.

### `eas.json`

```json
{
  "build": {
    "family-android": {
      "android": { "buildType": "apk" },
      "distribution": "internal",
      "channel": "family"
    }
  }
}
```

Android: APK, “fontes desconhecidas” uma vez, arquivo no WhatsApp/Drive. Passo-a-passo curto junto com o arquivo.

Simulator iOS não precisa de certificado. Não gera IPA. Não instala em iPhone físico de parente.

Quando (se) a família pedir iPhone de verdade: Apple Developer + TestFlight. Até lá, o código iOS existe, o build de loja não.

### O que não pode dar errado

1. **Keystore Android** com backup fora da máquina. Perdeu, todo mundo reinstala.
2. **EAS Update** no channel `family`. Correção de JS sem rebuild. Código nativo (áudio, Clerk) exige APK novo.
3. **Dev client.** Não roda no Expo Go.

### Repo público

Pode ser público. O código do app não precisa de segredo. As chaves **nunca** entram no git.

Fica fora do repositório (`.gitignore` + dashboard):

| O quê | Onde vive |
|---|---|
| `AZURE_SPEECH_KEY` | Env do Convex |
| `GEMINI_API_KEY`, `OPENAI_API_KEY`, `XAI_API_KEY` | Env do Convex |
| Clerk **Secret Key** (`sk_...`) | Só no dashboard do Clerk. Este app nem usa no cliente. |
| `CONVEX_DEPLOY_KEY` | CI / máquina local, nunca commitada |
| Keystore `.jks` / `.keystore` e a senha | Backup privado, EAS credentials |
| `.env`, `.env.local` | gitignore |

Pode aparecer no cliente (e portanto no repo):

- Clerk **Publishable Key** (`pk_...`). Foi feita pra isso. Alguém pode spammar signup no seu Clerk. Restriction de origem no dashboard se incomodar.
- URL do deployment Convex (`https://….convex.cloud`). É o endpoint público do app. Auth nas functions protege os dados. Sem a secret, ninguém escreve.

O plano não contém chaves. Variáveis públicas e exemplos não substituem a configuração dos serviços.

---

## 11. Custos estimados (uso familiar)

| Item | Custo |
|---|---|
| Azure Speech F0 | US$ 0 dentro das 5 horas mensais de STT, compartilhadas com o outro projeto |
| Convex free tier | **US$ 0** |
| Clerk free tier | **US$ 0** |
| Gemini Flash | **US$ 0** no free tier, para o volume familiar |
| GPT-4o-mini | Centavos, só se o Gemini falhar |
| Grok | Só se ligar na env |
| EAS Build | Free tier tem fila |
| Apple Developer | **US$ 0 agora.** Simulator não cobra. TestFlight fica pra depois. |

40 áudios de 30s = 20 minutos de STT. O consumo é somado ao do outro projeto que usa o mesmo recurso.

A API de áudios curtos funciona no F0. Acompanhar o consumo do recurso compartilhado. [Limites da Azure](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/speech-services-quotas-and-limits).

---

## 12. Riscos e mitigações

| Risco | Mitigação |
|---|---|
| Latência 3–6s na voz | Mostrar transcript assim que o Azure devolver, antes da LLM. |
| Transcrição erra termo de mercado | Hints do dono na classificação + revisão. |
| Gemini fora / JSON ruim | Retry em GPT-4o-mini, depois revisão com transcript cru. |
| Grok como padrão | Não. Env opt-in. |
| Reenvio duplica intake | Índice `by_storage`. |
| Áudio acumulando no Convex | `storage.delete` depois da transcrição. |
| Parente com iPhone | APK não instala. Combinado: Android nesta versão. |
| Email errado na permissão | Essa pessoa vê todas as listas ativas. Revogar é apagar a linha. Confirmar o endereço na UI. |
| Email do Clerk diferente do que a família usa | O match é o email da conta Clerk, lowercase. Google login com o Gmail certo resolve. |
| Chave commitada no git público | `.gitignore` no dia um. Env só no Convex / EAS. |
| Lock-in Convex | Aceito. Plano B: Workers + D1 + Hono. |
| Perda do keystore | Backup em dois lugares no primeiro build Android. |

---

## 13. Próximos entregáveis

1. Validar o fluxo completo no aparelho com Azure/LLM, incluindo dicionário, repetição, reordenação, histórico e restauração.
2. Validar compartilhamento e revogação com duas contas reais, além de retomada offline.
3. Entrar na conta Expo, vincular o projeto EAS, configurar `EXPO_PUBLIC_EAS_PROJECT_ID`, gerar o APK de distribuição e guardar o keystore fora da máquina.
4. Validar uma atualização pelo canal `family` no APK instalado.
