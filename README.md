# 📚 Projeto Biblioteca

> Editor de conteúdo inspirado no Notion, com tema visual de biblioteca física.
> Frontend React + Tailwind · Google Drive como backend · Deploy no GitHub Pages.

---

## Fases implementadas

| Fase | Status | Descrição |
|------|--------|-----------|
| 1 — Estabilização | ✅ | OAuth, drag & drop de blocos, tema visual |
| 2 — Blocos Avançados | ✅ | Segmentos com marks, toggle, colunas, KaTeX, bookmark |
| 3 — Database | ✅ | Schema no Drive, CRUD, Table/Gallery/List views, filtros |
| 4 — Views Avançadas | ✅ | Calendar, Timeline, relation, rollup, formula, coloração condicional |
| 5 — Navegação & UX | ✅ | Sidebar hierárquica, breadcrumb, Ctrl+K, templates, histórico, import/export |
| 6 — Colaboração | ✅ | Compartilhamento Drive, comentários via polling, presença via polling |

---

## Instalação e dev local

```bash
npm install
npm run dev
```

Acesse `http://localhost:5173`.

```bash
npm test        # regras puras: fórmulas, filtros, datas, CSV, Markdown, blocos
npm run lint    # pega import esquecido e variável inexistente
npm run build
```

---

## Deploy no GitHub Pages

### 1. Caminho do site (opcional)

O workflow publica em `/nome-do-repo/` automaticamente. Só para domínio próprio ou
`usuario.github.io`, crie em Settings → Variables → Actions:

```
GITHUB_PAGES_BASE = /
```

### 2. Autorizar a origem no Google Cloud Console

Em [console.cloud.google.com](https://console.cloud.google.com) → APIs & Services → Credentials → seu OAuth Client ID:

- Adicionar em **Authorized JavaScript origins**:
  - `http://localhost:5173`
  - `https://usuario.github.io` ← sua URL exata do Pages

### 3. Push para `main`

O workflow `.github/workflows/deploy.yml` roda automaticamente e publica a pasta `dist/`.

---

## Estrutura de arquivos

```
src/
  App.jsx                       ← rotas (HashRouter); LibraryLayout envolve as telas de uma biblioteca
  index.css                     ← tema; .papel e .escuro trocam as cores conforme a superfície

  contexts/
    AuthContext.jsx             ← login Google, aviso de sessão expirada
    LibraryContext.jsx          ← biblioteca aberta: meta, páginas, estantes, uploads
    NavigationContext.jsx       ← árvore, breadcrumb, favoritos, histórico de versões
    CollaborationContext.jsx    ← compartilhamento, comentários, presença
    DatabaseContext.jsx         ← estante aberta: schema, itens, views, relações
    ShellContext.js             ← ações da moldura usadas pelas telas

  hooks/
    useAutoSave.js              ← salvamento da página + rascunho local
    useWriteQueue.js            ← fila de gravação da estante e dos metadados
    useDriveSrc.js              ← mostra imagens privadas do Drive

  components/
    layout/                     ← login, grade de bibliotecas, início da biblioteca
    editor/
      AppShellV6.jsx            ← moldura: sidebar, barra superior, janelas globais
      PageEditor.jsx            ← carrega e salva a página
      PageEditorShell.jsx       ← breadcrumb, histórico, exportar, mais ações
      BlockEditor.jsx           ← editor de blocos (páginas e itens de estante)
      BlockList / Block / blocks/
      RichText.jsx              ← texto formatado; InlineToolbar, SlashMenu, MentionPicker
    database/                   ← DatabaseView, toolbar, células, ItemModal, views/
    sidebar/ breadcrumb/ search/ templates/ history/ comments/ sharing/ presence/ ui/

  lib/
    drive.js                    ← única porta para a API do Drive
    database.js  filters.js  formula.js  propValue.js  dates.js
    blocks.js  richText.js  importExport.js  url.js  cache.js  constants.js
tests/lib.test.js
```

---

## Atalhos do editor

| Atalho | Ação |
|---|---|
| `/` | menu de blocos |
| `@` | link para outra página ou estante |
| `# ` `## ` `### ` `- ` `1. ` `[] ` `> ` ` ``` ` `---` | converte o parágrafo |
| Ctrl+B / I / U / E, Ctrl+Shift+S | negrito, itálico, sublinhado, código, tachado |
| Ctrl+Z / Ctrl+Shift+Z | desfazer, refazer |
| Tab / Shift+Tab | nível da lista |
| Ctrl+S | salva e guarda uma versão |
| Ctrl+K · Ctrl+Shift+M | busca · comentários |

---

## Estrutura de dados no Drive

```
Drive raiz/
  [uuid-biblioteca]/
    _meta.json              ← título, ícone, cor e hierarquia das páginas (pageTree)
    _presence.json          ← quem está online (criado só em biblioteca compartilhada)
    pages/
      [uuid-page].json      ← conteúdo da página (blocos + metadados)
      [uuid]_comments.json  ← comentários da página (Fase 6, criado ao 1º comentário)
    databases/
      [uuid-db]/
        _schema.json        ← propriedades e views do database
        [uuid-item].json    ← cada item é uma página de database
    assets/
      cover.[ext]
      [uuid-imagem].[ext]
```

---

## Decisões de arquitetura — Fase 6 sem backend

| Feature | Solução | Limitação |
|---|---|---|
| Compartilhamento | Drive Permissions API | Sem permissão por linha/bloco. Com o escopo `drive.file`, a pessoa convidada vê os arquivos no Google Drive, mas o app dela não os enxerga; abrir pelo app exige o Google Picker ou o escopo `drive` (que passa por verificação do Google) |
| Comentários | `_comments.json` + polling 30s | Atraso de até 30s entre usuários |
| Presença | `_presence.json` + polling 15s | Atraso de até 15s; só em biblioteca compartilhada |
| Histórico de versões | IndexedDB | Fica só no navegador onde a edição foi feita |
| Notificações | ❌ Não implementado | Requer backend (e-mail/push) |
| Edição simultânea com merge | ❌ Não implementado | Requer CRDT + WebSocket |

Se no futuro precisar de colaboração em tempo real, substitua `CollaborationContext.jsx`
por uma implementação com Supabase Realtime ou Cloudflare Durable Objects —
a interface pública do contexto não muda.

---

## Tema visual

Paleta "biblioteca física":

| Variável CSS | Hex | Uso |
|---|---|---|
| `--cor-fundo` | `#1C1610` | Madeira escura — fundo principal |
| `--cor-superficie` | `#2A1F14` | Prateleira — sidebar, modais |
| `--cor-card` | `#F5EDD6` | Papel envelhecido — texto sobre fundo escuro |
| `--cor-card-hover` | `#EDE0C4` | Papel mais claro — hover de cards |
| `--cor-texto` | `#2C1810` | Tinta — texto sobre papel |
| `--suave` | `#6B4C3B` no papel, `#B8A088` na madeira | Labels, placeholders |
| `--cor-destaque` | `#8B4513` | Couro — botões primários |
| `--cor-ouro` | `#C9A84C` | Dourado de lombada — destaques, ativo |
| `--cor-borda` | `#5C3D1E` | Madeira clara — bordas |

Fontes: `Georgia, 'Playfair Display', serif` para conteúdo e UI principais.
