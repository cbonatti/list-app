# Validação antes de distribuir

Os testes automatizados usam provedores simulados. Estes cenários precisam ser executados com o APK e contas reais:

- Entrar, fechar e reabrir o app; confirmar que as listas abrem sem novo login.
- Criar uma lista com o nome sugerido e adicionar, editar, remover e reordenar itens. Conferir itens sem categoria em Outros.
- Cadastrar Bob → Leite fermentado, gravar “dois Bob e três maçãs”, parar uma vez e conferir a revisão antes de confirmar.
- Arquivar, consultar o histórico, restaurar e repetir uma lista. Restaurar conserva marcações locais; repetir começa sem marcações.
- Criar o mesmo produto em duas listas anteriores e verificar a sugestão em uma terceira lista. Tocar na sugestão deve preencher os campos sem inserir automaticamente.
- Abrir uma lista online, ativar modo avião e usar a entrada de listas salvas. Marcar compras, fechar e reabrir; verificar persistência.
- Com duas contas verificadas, conceder acesso por email, editar em ambos os aparelhos e confirmar que os itens sincronizam, mas as marcações não. Revogar e conferir a remoção após sincronizar.
- Testar falha de conexão no envio de áudio, retry e retomada de revisão após fechar o app.

# Distribuição

Execute `npx eas-cli login` na máquina e vincule a conta/projeto com `npx eas-cli init`. Configure o UUID em `EXPO_PUBLIC_EAS_PROJECT_ID` localmente e no ambiente do build. Confira as URLs Convex e a chave pública Clerk que serão usadas no APK.

Gere `npx eas-cli build --platform android --profile family-android`. Salve o keystore e sua senha em armazenamento privado fora da máquina. Instale o APK e teste sem Metro. Publique uma alteração simples de JS pelo canal `family` e confirme que chega ao aparelho.

O APK local de validação usa a assinatura de debug existente e o backend de desenvolvimento. Ele não substitui o APK de distribuição assinado via EAS. O canal OTA só funciona depois do vínculo com o projeto Expo.
