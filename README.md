# Outthinker

Um quadro de memória para quem pensa com os olhos. Cole links, vídeos do YouTube, textos, imagens e GIFs: o app
guarda tudo, sugere onde cada coisa fica e deixa a decisão com você.

Roda no **Windows**, no **Linux** e no **Android**. Sem conta, sem servidor: os quadros ficam no seu aparelho.

![O quadro, com grupos de vídeos, páginas, notas e desenhos](docs/quadro.png)

| Foco: o vídeo com o que está perto dele | Organizar: tudo em colunas |
| --- | --- |
| ![Vídeo aberto com notas e momentos](docs/foco.png) | ![Quadro organizado em colunas](docs/organizar.png) |

<p>
  <img src="docs/celular.png" width="240" alt="No celular, o quadro vira uma coluna">
  <img src="docs/celular-detalhes.png" width="240" alt="Detalhes de um cartão no celular">
  <img src="docs/celular-desenho.png" width="240" alt="Desenho em tela cheia no celular">
</p>

## O que ele faz

- **Guarda qualquer coisa.** Cole (Ctrl+V), solte na janela ou use Compartilhar no Android. Links ganham título,
  descrição e imagem; vídeos ganham capa e canal.
- **Lê o texto dos prints.** No **+**, escolha *Nota a partir de um print* (Shift+N no computador), cole o print ou
  compartilhe um ou vários no Android. O app separa as notas, você confere e escolhe onde guardar. A leitura é
  toda feita no aparelho, em português e inglês, e funciona sem internet.
- **Sugere o grupo.** O que chega espera em *Para organizar*, com uma sugestão feita no próprio aparelho, pelas
  palavras, pelo canal e pelo site. Nada sai do lugar sem você pedir.
- **A sua posição vale mais que a grade.** Arraste e solte: o item fica onde você deixou, dentro ou fora dos grupos, com
  o Organizar ligado ou não, e a grade desvia dele. Dá para fazer uma fileira única: o grupo alarga para ela caber. Com o
  ímã ligado, ele se alinha com os vizinhos (Alt solta livre). Em cima de um cartão da grade, entra na fila dela, e o
  tracejado mostra onde vai cair. *Devolver à grade*, na barra ou no menu, desfaz a escolha.
- **Vários de uma vez.** Segure Ctrl e clique nos cartões e grupos, ou arraste pelo vazio. Depois mova, apague ou junte
  tudo num grupo novo (Ctrl+G).
- **Lixeira.** O que você apaga vai para a lixeira do quadro (tecla X), e um grupo leva tudo que está nele. De lá dá para
  restaurar ou apagar de vez. Ela não vai na cópia em arquivo.
- **Girar.** Cartões e grupos giram pela alça, pelo botão da barra ou com R (Shift+R volta). Um grupo gira com tudo dentro.
- **Mudar o tamanho.** Puxe a borda ou o canto direto no quadro, sem selecionar antes nem abrir outra tela. Largura e altura são independentes. Shift no canto mantém a proporção, e um duplo clique na alça volta à altura do conteúdo. Imagens mudam inteiras, sem corte; com Shift, esticam. Textos nunca ficam cortados. Vale também dentro dos grupos e com o Organizar ligado: um item pode ficar do tamanho de um ícone ou ocupar várias colunas, e um grupo fica com a largura exata que você der. Se um item ficar mais largo que o grupo, o grupo acompanha.
- **Andar pelo quadro.** Setas do teclado, M, Espaço + arrastar ou dois dedos. Com Shift, as setas andam mais rápido.
- **Grupos dentro de grupos.** Solte um grupo em cima de outro e ele se encaixa nas colunas. Minimize o que não está
  usando: só o nome fica à vista.
- **Organiza sozinho, se você quiser.** O botão *Organizar* separa tudo em poucas categorias largas (Arte, Música,
  Vida e viagem...), arruma em colunas e mantém assim.
- **Nada do seu quadro sai do aparelho.** As categorias são escolhidas por um dicionário de sentidos em português e
  inglês que vem dentro do app. Para organizar, a internet só serve para ler título, capa e descrição no próprio site do link.
- **Pensa junto com o vídeo.** O modo foco mostra só o vídeo, o motivo de ter guardado, momentos marcados e o que está perto dele no quadro.
- **Textos, notas e desenhos.** Markdown com tarefas, cor em trechos do texto, notas coloridas, caneta, marcador e marca-texto.
- **Imagens e GIFs.** Girar, redimensionar, recortar sem perder o original, pausar a animação. As imagens só carregam perto da tela.
- **Quadros em arquivo.** *Salvar uma cópia* gera um `.board` que abre igual nos três sistemas. Também abre quadros
  do Outboard Outthink (`.board`) e do Distraction Free Tube (`.quadro.json`).

A tecla `?` mostra todos os atalhos.

## Como foi feito

[Tauri 2](https://tauri.app) (Rust) com TypeScript puro, sem framework.

| Onde | O quê |
| --- | --- |
| `src/model.ts` | O quadro como dados: itens, grupos, espaço livre, leitura segura do arquivo |
| `src/tidy.ts`, `src/suggest.ts` | Arrumar em colunas, sugerir grupos e criar categorias, sem tocar na tela |
| `src/topics.ts`, `src/meaning.ts` | Os assuntos que o app conhece e o dicionário de sentidos |
| `scripts/sentidos.py` | Gera o dicionário (`public/sentidos.bin`) |
| `src/board.ts`, `src/card.ts` | O quadro na tela: só o cartão que mudou é redesenhado |
| `src/ocr` | A leitura de prints: o Tesseract num trabalhador sem acesso à rede, e a separação do texto em notas |
| `src/receive.ts` | A conferência do que foi lido ou chegou pelo Compartilhar |
| `src/store.ts`, `src/boards.ts` | Desfazer, salvar sozinho e trocar de quadro |
| `src/file.ts` | O arquivo `.board` e os formatos dos dois apps de origem |
| `src-tauri/src` | Gravação atômica em disco, imagens, prévias de links e a página do player no Linux |

### Imagens leves, sem perder qualidade

- **Na tela** (`src/sharp.ts`, `src/shrink.ts`): cada imagem aparece por uma cópia no tamanho em que é vista, sempre com
  pelo menos um pixel dela para cada pixel da tela. De perto entra o original. As cópias são sem perdas, ficam em
  `mini/` no aparelho e não entram no `.board`. O que sai de vista sai também da memória.
- **No disco** (`src/compact.ts`, `src-tauri/src/boards.rs`): os PNGs são regravados em menos bytes com exatamente os
  mesmos pixels, um por vez, quando ninguém está mexendo. Vale para todos os quadros, também os antigos, e o nome do
  arquivo não muda. JPEG, WebP e GIF ficam como estão: diminuí-los de verdade custaria qualidade.
- **No desfazer** (`src/history.ts`): cada passo guarda só o que mudou.

### A leitura de prints não usa a internet

O programa de leitura e os idiomas (`public/ocr`) são arquivos do próprio app, nunca baixados. A imagem é lida num
trabalhador separado que fecha todas as saídas de rede antes de receber qualquer print, e o Tesseract que vai junto
não abre imagens por link nem tem a janela de depuração. `tests/ocr.test.ts` lê um print com a rede vigiada e falha se
houver qualquer tentativa de conexão.

### O arquivo `.board`

Um zip com `board.json` e as imagens em `media/`, com o nome tirado do conteúdo de cada uma. O campo `formatVersion`
protege seus quadros: um arquivo de versão mais nova nunca é aberto pela metade nem sobrescrito, e campos desconhecidos são mantidos.

## Rodar e gerar

Precisa de Node 24, Rust e dos [requisitos do Tauri](https://tauri.app/start/prerequisites/).

```sh
npm install
npm run tauri dev          # abre o app
npm test                   # testes do quadro
cargo test --manifest-path src-tauri/Cargo.toml --lib
npx tauri build --no-bundle
```

`npm run dev` abre só a tela no navegador, com os quadros guardados nele: bom para mexer no visual.

Os executáveis dos três sistemas saem em **Actions > Build > Run workflow**. No Windows é um `.exe` portátil, sem
instalador; no Linux, um AppImage; no Android, um APK de teste.

## Licença

[GPL-3.0](LICENSE). A fonte Excalifont é distribuída sob a [SIL Open Font License](https://openfontlicense.org).

O dicionário de sentidos (`public/sentidos.bin`) é uma versão reduzida do
[ConceptNet Numberbatch 19.08](https://github.com/commonsense/conceptnet-numberbatch), de Robyn Speer, Joshua Chin e
Catherine Havasi, e segue a licença dele, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

A leitura de prints usa o [Tesseract](https://github.com/tesseract-ocr/tesseract), por meio do
[tesseract.js-core](https://github.com/naptha/tesseract.js-core), com os idiomas `por` e `eng` do
[tessdata_fast](https://github.com/tesseract-ocr/tessdata_fast). Os três seguem a
[Apache 2.0](public/ocr/LICENSE.txt). O Tesseract inclui a [Leptonica](http://www.leptonica.org), sob a licença BSD de duas cláusulas.
