# Chronos Calendar

Software desktop de calendário modular construído com **Electron + React + TypeScript + Tailwind CSS**, com sincronização bidirecional com o **Google Calendar**, temas **Claro / Escuro / Sistema**, visualizações **Semanal, Mensal e Anual** e **notificações nativas no Windows**.

## Funcionalidades

- **Visualização Semanal interativa (estilo Google Calendar)**:
  - **Arrastar para criar**: clique e arraste na grade horária para criar uma atividade com ajuste de 15 em 15 minutos.
  - **Arrastar para mover e redimensionar**: mova atividades entre horários/dias ou arraste a borda inferior para alterar a duração.
  - Eventos simultâneos organizados lado a lado automaticamente + faixa dedicada para eventos de dia inteiro.
- **Visualização Mensal**: grade completa com cartões coloridos por agenda, indicador de hoje e popover de resumo para dias cheios.
- **Visualização Anual**: visão panorâmica dos 12 meses com marcadores coloridos nos dias com compromissos e painel lateral de inspeção rápida.
- **Múltiplas Agendas personalizadas**: crie agendas com **nome**, **descrição**, **cor específica** (paleta ou seletor hexadecimal livre) e lembrete padrão.
- **Sincronização Google Calendar (1-clique via navegador / OAuth 2.0 PKCE)**:
  - Funciona imediatamente offline (armazenamento local) e sincroniza bidirecionalmente com 1 clique no botão **Entrar com Google**.
  - As credenciais do aplicativo ficam embutidas em `google-oauth.json` (carregado por [googleOAuthConfig.ts](src/main/sync/googleOAuthConfig.ts)) e os tokens da conta ficam criptografados com `Electron safeStorage`.
- **Notificações perto do horário**: alertas nativos do Windows + avisos internos no app + opção de manter na bandeja do sistema.
- **Módulo de Controle de Projetos (v1.1.0)**:
  - **Árvore de Projetos + Visão Geral (Grafo Global)**: crie pastas de projetos, visualize todos os projetos no espaço interativo e conecte projetos arrastando as alças das bolinhas.
  - **Notas em Markdown Live Preview + Grafo estilo Obsidian**: edição unificada em tela única (títulos `#`, divisões `---`, checklists clicáveis, negrito, código e `[[wiki-links]]` renderizados na hora) + grafo interativo por projeto.
  - **TO-DO por Categorias/Módulos**: organize tarefas em categorias independentes por projeto com barra de progresso, prioridade, prazo e filtros.
- **Controle de Terminais em Abas (v1.2.0)**: abra múltiplas abas de **PowerShell** e **CMD**, renomeie abas, escolha a pasta inicial, navegue no histórico (`↑/↓`), interrompa processos (`Ctrl+C`) e mantenha sessões rodando mesmo ao alternar para o Calendário ou Projetos.
- **Atalho Global da Bandeja (v1.2.0)**: configure qualquer atalho global do Windows (padrão `Alt+Shift+C`) em **Configurações → Geral & Tema** para minimizar o Chronos na bandeja do sistema e trazê-lo de volta instantaneamente de qualquer aplicativo.
- **Atualização automática de versões anteriores**: o instalador Windows (NSIS) atualiza qualquer versão anterior instalada na máquina preservando todos os dados locais, agendas, projetos e credenciais.
- **Tema Claro, Escuro e Automático (Sistema)**.

## Arquitetura Modular (pronta para futuras funcionalidades)

O projeto foi desenhado para facilitar a adição de novos recursos sem acoplamento:

1. **Sistema de Módulos (`src/renderer/core/moduleRegistry.ts`)**:
   - Adicione novos módulos em `src/renderer/modules/` implementando `CalendarModule` para registrar widgets na barra lateral, ações na barra superior ou novas visualizações (ex: Pomodoro, Lista de Tarefas, Hábitos, IA).
   - Os usuários podem ativar/desativar módulos em **Configurações → Módulos**.
2. **Event Bus tipado (`src/renderer/core/eventBus.ts`)**:
   - Escute eventos como `event:created`, `event:updated`, `calendar:created` e `notification:fired` sem modificar os componentes principais.
3. **Provedores de Sincronização (`src/main/sync/SyncProvider.ts`)**:
   - A integração do Google Calendar implementa a interface `SyncProvider`, permitindo plugar facilmente Outlook, iCloud/CalDAV ou Notion no futuro.
4. **Adaptador de Armazenamento (`src/main/storage/StorageAdapter.ts`)**:
   - Isola a persistência local para facilitar migrações futuras (ex: SQLite ou criptografia adicional).

## Como executar

```bash
# Modo desenvolvimento (hot reload)
npm.cmd run dev

# Compilar e iniciar o aplicativo desktop
npm.cmd start

# Gerar instalador Windows (.exe)
npm.cmd run dist
```

Ou clique duas vezes em `iniciar-chronos.bat` na raiz do projeto.
