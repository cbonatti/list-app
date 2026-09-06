# Lista

Lista de compras para a família, com Expo, Clerk e Convex. Distribuição por APK Android; desenvolvimento iOS no Simulator.

## Ambiente

```bash
npm install
cp .env.example .env
```

Preencha `EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY` e `EXPO_PUBLIC_CONVEX_URL` no ambiente local. Chaves de Azure e LLM ficam somente nas variáveis do backend Convex.

No Clerk, configure login por email e senha, com confirmação por código de email. O app envia, verifica e reenvia esse código no cadastro. Ative a integração Convex e o JWT template `convex`, com os claims:

```json
{
  "aud": "convex",
  "email": "{{user.primary_email_address}}",
  "email_verified": "{{user.email_verified}}",
  "name": "{{user.full_name}}"
}
```

[Referência dos templates JWT do Clerk](https://clerk.com/docs/guides/sessions/jwt-templates).

O claim `email_verified` deve chegar ao Convex como booleano `true` para vincular permissões. Sem ele, a conta pode criar suas listas, mas o email permanece pendente no compartilhamento. Não desative a verificação para contornar o cadastro. Não configure outros campos obrigatórios ou MFA antes de implementar essas etapas no app.

No dashboard do Convex, configure:

| Variável | Valor |
|---|---|
| `CLERK_JWT_ISSUER_DOMAIN` | Issuer do JWT Clerk |
| `AZURE_SPEECH_KEY` | KEY 1 ou KEY 2 do recurso Azure Speech |
| `AZURE_SPEECH_REGION` | Região do mesmo recurso. Padrão deste projeto: `eastus` |
| `AZURE_SPEECH_ENDPOINT` | Opcional. Endpoint do recurso, sem o caminho `/speechtotext/...` |
| `GEMINI_API_KEY` | Provedor principal |
| `OPENAI_API_KEY` | Fallback GPT |

Para o recurso `EventosServiceSpeech` mostrado no portal, a região é `eastus` e o endpoint é `https://eastus.api.cognitive.microsoft.com/`. Use uma das duas chaves. Esse recurso está no Free F0 e atende à API de áudios curtos usada pelo app. Não é necessário alterar para S0. Reutilizar o recurso compartilha consumo e limites com o outro projeto.

O backend usa Speech-to-Text REST para áudios curtos, com `pt-BR`. O endpoint regional é `https://eastus.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1`. Se a variável de endpoint contiver o endereço genérico do portal, o app converte o endereço para o serviço STT da mesma região. Também aceita domínio próprio `*.cognitiveservices.azure.com`. [Documentação da API](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/rest-speech-to-text-short), [limites por tier](https://learn.microsoft.com/en-us/azure/ai-services/speech-service/speech-services-quotas-and-limits).

`VOICE_DISABLED=1` no Convex esconde o microfone e bloqueia uploads/processamento. `EXPO_PUBLIC_VOICE=0` esconde o botão no app. `LLM_PROVIDER=grok` e `XAI_API_KEY` ativam o provedor opcional. Os modelos podem ser sobrescritos com `GEMINI_MODEL`, `OPENAI_MODEL` e `XAI_MODEL`.

## Desenvolvimento e distribuição

```bash
npx convex dev
npx expo run:android
# Ou, para iOS Simulator:
npx expo run:ios
```

A versão 1.0.1 inclui o módulo Android local `modules/speech-audio`, descoberto pelo autolinking do Expo. Ele usa o decoder do Android para converter a gravação AAC em WAV PCM, sem serviço de conversão externo. O iOS grava WAV diretamente. É necessário gerar um novo dev client/APK para essa mudança; atualizar apenas o JavaScript não instala o módulo.

Depois do primeiro build nativo, mantenha `npm run convex:dev` em um terminal e `npm start` em outro. O primeiro sincroniza as funções do backend; o segundo atualiza o JavaScript do app. Para sincronizar o backend uma única vez, use `npx convex dev --once`. Rodar apenas `convex codegen` não atualiza as funções executadas no servidor.

O projeto usa dev client. Alterações de dependências nativas exigem outro build.

Há um perfil `development` no EAS para Android e iOS Simulator. Para o APK da família:

```bash
npx eas-cli build --platform android --profile family-android
```

Antes do primeiro build EAS, vincule/crie o projeto na sua conta Expo e configure `EXPO_PUBLIC_EAS_PROJECT_ID` com seu UUID, tanto localmente quanto no ambiente EAS usado pelo build. `app.config.ts` define `extra.eas.projectId`, URL de Updates e runtime baseado na versão do app. Sem o UUID, as atualizações OTA ficam desligadas; não existe um projeto EAS fictício no código.

Para publicar JS compatível com o APK instalado:

```bash
npx eas-cli update --channel family --message "Descrição da correção"
```

Mude a versão do app e gere um APK novo quando mudar código/dependências nativas. Guarde o keystore Android e sua senha fora do repositório.

## Offline

Abra cada lista com internet uma vez. Ela fica disponível em “Abrir listas salvas neste aparelho”, inclusive nas telas de inicialização e login, sem esperar uma conexão com Clerk/Convex. Essa tela permite leitura e marcação local de compras, sem chamadas ao backend.

O cache `offline-lists:v2` guarda as listas abertas da última conta provisionada. Trocar de conta ou sair apaga os snapshots; a home online remove listas arquivadas ou cujo acesso foi revogado. Uma revogação remota só pode remover uma cópia offline quando o aparelho voltar a consultar o servidor. As marcações continuam em `checks:{listId}` e não sincronizam entre aparelhos.

## Voz e revisão

`startIntake` verifica acesso, cria a revisão e agenda o processamento na mesma transação. Fechar o app depois dessa mutation não interrompe o trabalho. O worker interno revalida acesso, trava uma tentativa por vez e ignora respostas de tentativas expiradas/descartadas. Há timeout de processamento de três minutos e retry autenticado.

O app limita gravações a 59 segundos, com margem para o teto de 60 segundos da API. Android captura AAC mono a 16 kHz e converte localmente; iOS grava WAV PCM mono, 16 kHz, 16 bits. O backend valida o cabeçalho, os chunks e a duração real do WAV. Áudios M4A criados por versões anteriores precisam ser gravados novamente, exceto quando o intake já tem transcrição salva.

A Azure recebe o WAV binário, sem multipart, com `Content-Type: audio/wav; codecs=audio/pcm; samplerate=16000`. O app lê `RecognitionStatus` e `DisplayText`, incluindo erros de silêncio/ruído mesmo quando o HTTP é 200. Essa API não recebe phrase list.

O F0 oferece 5 horas mensais de STT e uma requisição simultânea. A tabela `speechSlots` serializa a etapa Azure entre todas as listas deste deployment. Ela tem expiração para permitir recuperação se um worker falhar. Isso não coordena o outro projeto que usa a mesma chave; um 429 informa ocupação ou franquia esgotada e permite retry manual. A Azure tem timeout de 90 segundos, incluindo leitura da resposta. Cada provedor LLM tem timeout de 20 segundos, incluindo a leitura da resposta. Falhas de JSON/itens no Gemini tentam GPT. Se ambos falharem, a revisão mantém a transcrição para inclusão manual. Os itens só entram na lista após confirmação.

O áudio é apagado ao salvar a transcrição ou descartar a revisão. Falhas anteriores à transcrição permitem retry por até 24 horas; depois, a limpeza agendada apaga o áudio. Uploads sem intake com mais de 24 horas são removidos por uma rotina a cada seis horas, em lotes de 100. A rotina verifica a ausência de intake antes de excluir, na mesma transação.

## Verificação

```bash
npm run typecheck
npm test
npx expo export --platform android --platform ios
```

Os testes usam Convex em memória e provedores simulados. Cobrem autorização, revogação, agendamento, concorrência, expiração, descarte, revisão obrigatória, fallback LLM, catálogo do dono, quantidades, isolamento do cache, requisição REST F0, validação WAV e fila entre listas. Não substituem login real, teste de microfone em aparelho, chamada Azure/LLM nem instalação do APK.

Plano e situação das fases: [plano-app-lista-compras.md](./plano-app-lista-compras.md).

## Dicionário de produtos

Em **Permissões → Dicionário de produtos**, cadastre apelidos como `Bob` → `leite fermentado`. Você pode editar e remover os termos. O dicionário pertence ao dono da lista e vale para novos áudios em todas as suas listas, inclusive os gravados por colaboradores.

As substituições ocorrem depois da transcrição e antes da classificação. Ignoram maiúsculas/minúsculas e só substituem palavras ou expressões inteiras. O áudio continua passando pela revisão. Se a transcrição escrever outra variante do apelido, cadastre também essa variante. Itens já salvos e entradas manuais não são alterados.

## Histórico, repetição e frequentes

A home tem a entrada “Histórico de listas”. Só o dono consulta suas arquivadas, restaura ou repete. Restaurar reabre a mesma lista, incluindo as marcações locais existentes. Repetir cria novos itens e uma nova lista com o nome `Mercado: dd/MM/yyyy`, sem copiar marcações. Também há “Repetir esta lista” nas listas ativas do dono.

Na lista, “Reordenar itens” mostra botões Subir/Descer dentro de cada categoria. Editores também podem reordenar. Ao abrir “Adicionar”, frequentes sugerem até oito produtos presentes em pelo menos duas das últimas 20 listas do dono. A contagem considera até 300 itens por lista e não sugere o que já está na lista atual. Tocar numa sugestão preenche os campos; confirme em Adicionar.

Roteiro de validação real e preparação da distribuição: [docs/validacao-familia.md](docs/validacao-familia.md). O APK local de validação ARM64 foi gerado em `dist/lista-validacao-arm64.apk`, diretório ignorado pelo Git.
