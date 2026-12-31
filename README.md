# ARQUIVO NOSTALGIA — DESENHOS CLÁSSICOS

Portal de preservação e catalogação dos desenhos animados exibidos na televisão
brasileira nas décadas de 1980 e 1990. Biblioteca digital nostálgica com visual
de locadora de VHS / TV de tubo e interface moderna: busca instantânea, filtros,
destaques, contadores e ficha individual de cada desenho com temporadas e
episódios localizados no Internet Archive.

> **Regra de ouro do projeto:** nenhum dado, link, temporada ou episódio é
> inventado. O que não foi confirmado aparece como **“não confirmado”**; se nada
> foi localizado no Internet Archive, a ficha diz
> **“Nenhum conteúdo localizado no Internet Archive”**.

## Como funciona

Site 100% estático (HTML5 + CSS3 + JavaScript vanilla, sem framework).
Todo o catálogo vive em **`data/cartoons.json`** — a interface apenas lê esse
arquivo e renderiza. Para adicionar desenhos, temporadas ou episódios, basta
editar o JSON; nenhum código precisa mudar.

Funcionalidades:

- Catálogo de cards com arte própria gerada em SVG/CSS (nenhuma capa oficial
  é reproduzida), cor temática por desenho e selo de destaque.
- Busca instantânea (sem recarregar) por título brasileiro, título original,
  década, país, emissora, temporada e nome de episódio — com ou sem acento.
- Filtros por década (anos 80/90), país de origem e disponibilidade no
  Internet Archive; ordenação por título ou ano de estreia; botão para limpar.
- Contadores de desenhos, temporadas catalogadas e episódios catalogados.
- Página individual por desenho via hash routing: `#/desenho/<id>`
  (ex.: `#/desenho/he-man`), com metadados, sinopse, emissoras brasileiras,
  status no Archive e hierarquia **Temporada → Episódios**.
- Responsivo (celular primeiro), acessível (foco visível, `aria-label`,
  navegação por teclado, `prefers-reduced-motion`).

## Estrutura

```
/arquivo-nostalgia
  /assets
    /images        (reservado; hoje a arte é gerada em SVG)
    /icons         (reservado)
  /css
    style.css      (design VHS/TV de tubo, responsivo)
  /js
    app.js         (inicialização, estado, eventos, roteamento por hash)
    catalog.js     (dados, rótulos de status, arte SVG, renderização)
    search.js      (busca, filtros e ordenação — funções puras)
    admin.js       (área administrativa #/admin — PIN, vídeos pessoais
                    e edição local do catálogo com overrides)
  /data
    cartoons.json  (O CATÁLOGO — única fonte de dados)
  index.html
  README.md
```

## Rodando localmente

O site lê `data/cartoons.json` com `fetch`, então precisa ser servido por HTTP
(abrir o `index.html` direto via `file://` faz o navegador bloquear o JSON —
nesse caso a página mostra um aviso explicando isso).

```bash
cd arquivo-nostalgia
python3 -m http.server 8000
# abra http://localhost:8000
```

## Schema de `data/cartoons.json`

```json
{
  "gerado_em": "2026-12-31T09:00:00-03:00",
  "desenhos": [
    {
      "id": "he-man",
      "titulo_brasil": "He-Man e os Mestres do Universo",
      "titulo_original": "He-Man and the Masters of the Universe",
      "ano_estreia": 1983,
      "pais": "Estados Unidos",
      "estudio": "Filmation",
      "emissoras_brasil": ["TV Globo"],
      "decada_popularidade": "1980",
      "sinopse": "Texto curto da sinopse…",
      "temporadas_total": 2,
      "episodios_total": 130,
      "cor": "#e63946",
      "destaque": true,
      "archive": {
        "status": "parcial",
        "idioma": "Português (dublado)",
        "dublagem_pt": true,
        "url_publicavel": "https://archive.org/details/…",
        "observacao": "Texto livre sobre o que foi localizado."
      },
      "video_oficial": {
        "youtube_id": "ID_DO_VIDEO",
        "titulo": "He-Man — Abertura oficial",
        "canal": "Nome do canal oficial",
        "tipo": "abertura"
      },
      "temporadas": [
        {
          "numero": 1,
          "nome_temporada": null,
          "episodios": [
            {
              "numero": 1,
              "nome_original": "Diamond Ray of Disappearance",
              "nome_traduzido": null,
              "ano": 1983,
              "idioma": "Português (dublado)",
              "link": "https://archive.org/details/…",
              "video_url": "https://www.youtube.com/watch?v=…",
              "status": "disponível"
            }
          ]
        }
      ]
    }
  ]
}
```

> O exemplo acima é apenas ilustrativo do formato. Preencha somente com dados
> pesquisados e confirmados.

### Campos

| Campo | Tipo | Observação |
|---|---|---|
| `id` | texto | Único, sem espaços/acentos. Vira a URL `#/desenho/<id>`. |
| `titulo_brasil` / `titulo_original` | texto | Título exibido no Brasil e título original. |
| `ano_estreia` | número ou `null` | Ano da estreia original. `null` = não confirmado. |
| `pais` / `estudio` | texto ou `null` | País de origem e estúdio responsável. |
| `emissoras_brasil` | lista de textos | Emissoras brasileiras confirmadas (ex.: TV Globo, SBT, TV Manchete, TV Cultura, Record, Bandeirantes, Cartoon Network). Lista vazia = não confirmado. |
| `decada_popularidade` | `"1980"`, `"1990"` ou `null` | Década de maior popularidade **no Brasil**. |
| `sinopse` | texto ou `null` | Sinopse curta. |
| `temporadas_total` / `episodios_total` | número ou `null` | Totais documentados da produção (não confundir com o que está catalogado no Archive). |
| `cor` | texto `#hex` | Cor temática do card/pôster gerado. |
| `destaque` | `true`/`false` | Aparece na seção “Destaques da locadora”. |
| `archive.status` | ver tabela abaixo | Disponibilidade confirmada no Internet Archive. |
| `archive.idioma` | texto ou `null` | Idioma do conteúdo localizado. |
| `archive.dublagem_pt` | `true`/`false`/`null` | Há dublagem em português? `null` = não confirmado. |
| `archive.url_publicavel` | texto ou `null` | Link direto do item/coleção no Archive. Só preencha se o item foi verificado **e** pode ser publicado (ver Direitos). |
| `archive.observacao` | texto | O que foi localizado, ressalvas etc. |
| `video_oficial` | objeto ou ausente | Abertura/trailer de **canal oficial** confirmado no YouTube: `{youtube_id, titulo, canal, tipo}` com `tipo` = `"abertura"` ou `"trailer"`. Embarcado via `youtube-nocookie.com` só após clique, um por vez, com crédito do canal. Sem o campo (ou com `youtube_id` inválido), a ficha mostra aviso honesto e nenhum player. Nunca use vídeo de canal de terceiro. |
| `videos` | lista de `{titulo, url}` ou ausente | Links de vídeo do desenho cadastrados pelo dono (pessoais, YouTube, Vimeo, `.mp4`/`.webm`). Aparecem na ficha na seção “Vídeos”, com play embarcado clique-para-carregar, um por vez (YouTube via `youtube-nocookie`, Vimeo, arquivo direto; outro link abre fora). Só URLs `http(s)`. Editável pela área administrativa (ver abaixo). |
| `temporadas[].numero` | número | Número real da temporada (nunca crie temporada artificial). |
| `temporadas[].nome_temporada` | texto ou `null` | Nome do arco/saga quando houver (ex.: `"Saga do Santuário"`); exibido como “Temporada N — Nome” e incluído na busca. Temporadas são recolhíveis (`<details>`, primeira aberta). |
| `temporadas[].episodios[]` | lista | Episódios catalogados daquela temporada. |
| `episodios[].numero` | número | Número do episódio na temporada. |
| `episodios[].nome_original` | texto | Nome original do episódio. |
| `episodios[].nome_traduzido` | texto ou `null` | Nome traduzido, quando conhecido. |
| `episodios[].ano` / `idioma` / `status` | número/texto ou `null` | Ano, idioma do arquivo e status de disponibilidade. |
| `episodios[].link` | texto ou `null` | Link direto no Archive. O botão “▶ Archive” só aparece se este campo existir. |
| `episodios[].video_url` | texto ou ausente | Link de vídeo **daquele episódio** (YouTube, Vimeo, `.mp4`/`.webm` ou outro `http(s)`), cadastrado pelo dono na área administrativa ou publicado no JSON. Na ficha, o episódio ganha o botão **“▶ Assistir”** com play embarcado clique-para-carregar (YouTube via `youtube-nocookie`, um vídeo por vez na página; outro link abre fora). Sem o campo, o episódio aparece como antes. |

### Valores de `archive.status`

| Valor | Significado exibido no site |
|---|---|
| `completo` | Conteúdo completo localizado no Internet Archive. |
| `parcial` | Temporadas parcialmente disponíveis. |
| `episodios_isolados` | Apenas episódios isolados localizados. |
| `nao_localizado` | “Nenhum conteúdo localizado no Internet Archive.” |
| `nao_confirmado` | Disponibilidade ainda não confirmada (pesquisa pendente). |
| `localizado_sem_link_direto` | Localizado, mas sem link direto publicado (direitos não confirmados). |

## Como adicionar conteúdo

### Novo desenho

1. Copie um objeto existente de `desenhos` em `data/cartoons.json`.
2. Troque `id` (único), títulos e `cor`; preencha os demais campos somente
   com dados confirmados — o resto fica `null`/lista vazia.
3. Salve e recarregue a página. Card, busca, filtros e contadores se ajustam
   sozinhos. Se `destaque` for `true`, ele entra nos destaques.

### Nova temporada / novo episódio

1. Dentro do desenho, adicione `{ "numero": N, "episodios": [ … ] }` em
   `temporadas` (ou acrescente episódios numa temporada existente).
2. Cada episódio segue o formato da tabela acima. Sem link confirmado e
   publicável, deixe `"link": null` — o episódio aparece catalogado, mas sem
   botão de acesso.
3. Não agrupe episódios de produções diferentes nem invente temporadas.

### Pesquisa no Internet Archive

Para cada título, pesquise em <https://archive.org/details/movies> pelo título
original, pelo título brasileiro e por variações de grafia. **Confira se o item
realmente corresponde à produção** (não basta o título aparecer na busca),
verifique se há reprodução disponível, idioma e dublagem, e só então registre
status, observação e links.

## Direitos autorais — regra de publicação de links

- Publique **somente** links de itens oficiais, de domínio público ou cuja
  situação de direitos esteja confirmada como publicável.
- Item localizado mas com direitos não confirmados →
  `status: "localizado_sem_link_direto"`, `url_publicavel: null` e
  `link: null` nos episódios. O catálogo registra a existência sem apontar
  direto para o arquivo.
- A arte dos cards é gerada em SVG/CSS pelo próprio site; nenhuma capa,
  pôster ou imagem oficial é copiada. Não substitua por imagens aleatórias
  como se fossem capas oficiais.
- Este é um catálogo feito por fãs, sem afiliação com emissoras ou estúdios,
  e não hospeda nenhum vídeo.

## Área administrativa (`#/admin`) — vídeos pessoais e edição do catálogo

Link discreto **“Área administrativa”** no rodapé, rota `#/admin`. É a área
pessoal do dono, com duas abas: **Meus vídeos pessoais** (links dos próprios
vídeos, ex.: gravados no celular e enviados para YouTube não listado, Vimeo
ou um arquivo `.mp4`) e **Editar catálogo** (editar os desenhos do site e
incluir links de vídeo em cada um).

- **PIN de 4 dígitos definido pelo dono** no primeiro acesso neste navegador
  (com confirmação). Não existe PIN padrão nem PIN no código: guarda-se só o
  **hash SHA-256 + salt aleatório** no `localStorage`. Teclado numérico na tela
  e teclado físico, envio automático no 4º dígito, PIN errado recusado.
  Desbloqueio vale só para a sessão do navegador (`sessionStorage`); há botão
  **Sair/bloquear**, **trocar PIN** (exige o atual) e **redefinir tudo**
  (apaga PIN e links locais, com confirmação).
- **CRUD de vídeos:** título, URL e observação opcional. Play embarcado com
  clique para carregar, um por vez: YouTube via `youtube-nocookie`, Vimeo via
  player oficial, `.mp4`/`.webm` direto com `<video controls>`; outros links
  abrem em nova aba. Só URLs `http(s)` são aceitas.
- **Exportar/importar JSON** da lista, para levar os links entre aparelhos
  (importação mescla sem duplicar URL).

### Aba “Editar catálogo”

Lista todos os desenhos do catálogo (publicados + adicionados localmente,
com selos “editado local” / “novo local” e contagem de vídeos). Por desenho
dá para editar: título no Brasil, título original, ano, país, estúdio,
emissoras no Brasil (separadas por vírgula), década, sinopse, destaque, a
**lista de links de vídeo do desenho** (`{titulo, url}` — adicionar, editar
e remover linhas) e o **link de vídeo de cada episódio** (seção abaixo).
Também dá para **adicionar desenho novo** (id gerado do título, sem
colidir com os existentes), **excluir desenho adicionado localmente** e
**restaurar original** num desenho do catálogo base (apaga a edição local
dele). Desenho do catálogo base não é excluído por aqui.

### Link de vídeo por episódio

No editor de cada desenho, a seção **“Episódios — links de vídeo”** (há um
botão no topo do editor que rola direto para ela) lista as temporadas
recolhíveis; ao abrir uma temporada, cada episódio ganha o campo
*“Cole o link do YouTube/Vimeo/MP4 deste episódio”* com **Salvar link** e
**Limpar link** na própria linha — salva na hora, sem recarregar e sem
perder o resto do editor. A **busca pelo nome do episódio** (sem acento,
aceita `t1e1`) encontra o episódio sem abrir temporada por temporada; os
campos só são renderizados da temporada aberta ou dos resultados da busca,
para desenhos grandes (291 episódios) continuarem leves no celular.
Episódio com link ganha o selo **“com link”** e, na ficha, o botão
**“▶ Assistir”** com player embarcado.

Atalho pela ficha: com o admin desbloqueado na sessão, cada episódio sem
link mostra **“＋ adicionar vídeo”** (com link, **“✏ trocar vídeo”**) e a
seção de temporadas mostra **“Editar vídeos dos episódios (admin)”** — os
links levam a `#/admin/<desenhoId>/<temporada>/<episódio>`, já no editor,
na temporada aberta e com o campo do episódio focado.

No armazenamento local, os links por episódio ficam no override como
`episodios_video: { "temporada:episodio": url }` (`null` apaga um
`video_url` já publicado). No merge e na exportação, cada link vira o campo
**`video_url` dentro do episódio**; importar um catálogo com `video_url`
reconhece os links de volta. **Restaurar original** e **apagar edições
locais** também limpam os links por episódio.

**Caminho no celular:** rodapé → **Área administrativa** → PIN → aba
**Editar catálogo** → **Editar** no desenho → botão **“▶ Links de vídeo dos
episódios”** (ou role até a seção) → busque o episódio pelo nome ou abra a
temporada → cole o link na linha dele → **Salvar link**. Ou, já na ficha do
desenho com o admin desbloqueado, toque em **“＋ adicionar vídeo”** no
episódio.

**Como funciona o merge:** `data/cartoons.json` nunca é alterado pelo
navegador. As edições ficam no `localStorage`
(`arquivo-nostalgia-admin-catalogo-v1`) como *overrides parciais* — só os
campos que mudaram, por `id` — mais a lista de desenhos adicionados. Na
carga (e a cada salvamento no admin, sem recarregar a página), o site mescla
os overrides sobre o JSON publicado: home, busca, filtros, contadores e
ficha deste navegador refletem as edições, e os links de vídeo aparecem na
ficha na seção **“Vídeos”**.

**Fluxo exportar → publicar:** **Exportar catálogo editado** baixa o JSON
completo já mesclado (`cartoons.json`, sem marcas internas). Para o visitante
público ver as edições, esse arquivo precisa ser publicado como novo
`data/cartoons.json` (commit/deploy normal do site). **Importar catálogo
JSON** faz o caminho inverso: lê um catálogo completo e o transforma em
overrides + adicionados locais, substituindo as edições locais atuais (com
confirmação; desenho do base ausente no arquivo importado não é apagado).
**Apagar edições locais** volta este navegador ao catálogo publicado.

### Limites (importante)

Site estático, **sem servidor e sem conta**: o PIN protege apenas esta
interface, neste navegador — não é segurança de verdade contra quem tem o
aparelho desbloqueado ou sabe inspecionar o navegador. Os links e as
**edições do catálogo** ficam salvos **só neste aparelho/navegador**
(`localStorage`): não são publicados no site, o visitante público não os vê,
não sincronizam entre aparelhos e somem se os dados do navegador forem
limpos (exporte os JSONs como backup). Editar em outro aparelho exige
exportar/importar ou publicar o catálogo mesclado. **Não guarde link
sensível aqui.** A criptografia do PIN exige contexto seguro (HTTPS ou
`localhost`).

## Publicação no GitHub Pages

1. Crie um repositório público chamado **`arquivo-nostalgia`**.
2. Envie o conteúdo desta pasta para a raiz do repositório
   (`index.html` na raiz, junto de `css/`, `js/`, `data/`, `assets/`).
3. No GitHub: **Settings → Pages → Build and deployment → Source:
   “Deploy from a branch”**, branch `main`, pasta `/ (root)`. Salve.
4. Em alguns minutos o site estará em
   `https://<usuario>.github.io/arquivo-nostalgia/`.
5. Confira: página inicial carrega os 25 desenhos, busca e filtros respondem,
   uma ficha `#/desenho/<id>` abre e os links do Archive funcionam.

Como todos os caminhos são relativos (`css/style.css`, `data/cartoons.json`),
o site funciona tanto na raiz de um domínio quanto em subpasta do GitHub Pages,
sem nenhuma configuração extra.
