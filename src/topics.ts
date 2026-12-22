/**
 * Os assuntos que o app reconhece sozinho, sem internet. São poucos e largos de propósito: um quadro com cinco
 * categorias cheias ajuda mais que um com quinze quase vazias.
 *
 * Cada linha tem palavras em português e inglês. `*` no fim aceita qualquer terminação, e `+` no começo marca
 * palavras que quase só aparecem naquele assunto (valem o dobro). `-` marca as que dizem o jeito, e não o assunto
 * ("aprenda violão" é música): valem pouco. Tudo é comparado sem acento e no singular.
 *
 * As palavras também servem de exemplo para o dicionário de sentidos (meaning.ts), que reconhece as parecidas que
 * não estão aqui.
 */
import { closeness, find, rarity, startingWith, version } from "./meaning";

export interface Topic { name: string; words: string; sites?: string; genres?: string }

export const TOPICS: Topic[] = [
  {
    name: "Animação",
    words: "animador* storyboard flipbook +claymation +evangelion +naruto +pokemon shonen +simpsons +totoro +akira gundam toon toons  spiderman " +
      "+animac* +animad* +animat* +cartoon* +anime animes +stopmotion disney pixar ghibli miyazaki norstein dreamworks looney filler shonen " +
      "+quadrinho* +gibi* +comic comics manga mangas hq hqs marvel batman superman monica making keyframe rigging ",
    genres: "Film & Animation",
  },
  {
    name: "Arte",
    words: "+pintando +ceramica +pottery clay argila +guache +gouache acrilica acrylic +oleo easel canvas mural grafite graffiti gravura +michelangelo +caravaggio +monet +gogh +frida +kahlo +vermeer +klimt +dali matisse tarsila portinari doodle* lettering caligrafia calligraphy " +
      "+desenh* +draw* +sketch* +ilustra* +illustrat* +pintur* +pintar pintor* paint* +aquarela* +watercolor* ink nanquim hachura* hatching bargue esboco* " +
      "pencil* lapis caneta pincel* brush* arte arts art artista* artist* artwork ateli* studio escultur* sculpt* museu* museum* galeria gallery impressionis* " +
      "renascimento renaissance moebius picasso +delacroix +rembrandt caricatur* retrato portrait* anatomia perspectiva perspective composicao " +
      "design* +tipograf* +typograph* logotipo* logo logos branding embalagem embalagen* packaging illustrator photoshop figma procreate blender zine zines adesivo* sticker* " +
      "criativ* creativ* criar criando craft* artesan* handmade ceramic* origami croche crochet bordado costura sewing marcenaria woodwork* " +
      "fotograf* photograph* lightroom render paleta* palette* wireframe mockup layout fonte fontes",
    sites: "behance.net dribbble.com artstation.com deviantart.com figma.com awwwards.com fonts.google.com unsplash.com flickr.com",
  },
  {
    name: "Música",
    words: "concerto show shows turne +beethoven +mozart +bach +chopin +beatles +nirvana +radiohead caetano djavan gilberto chico elis jobim beat beats refrao chorus ukulele saxofone sax trompete trumpet violin violino cello flauta flute sanfona ritmo rhythm disco vinil vinyl " +
      "+music* +song* +cancao cancoe* +guitar* +violao violon* +piano* +bateria drums drummer bass baixista vocal* cantor* cantora* cantar singer* singing " +
      "+funk +samba +rap hiphop +jazz +rock +bossa sertanejo mpb pagode forro reggae techno blues metal concert* orquestra* orchestra* sinfonia symphony " +
      "album* banda bandas remix cover lyrics letra acorde* +chord* melodia* melody harmonia harmony solo solar riff* synth* sintetizador* playlist* lofi acoustic acustico beatmaker " +
      "compositor* composer* mixagem mixing masterizacao mastering spotify",
    sites: "open.spotify.com spotify.com soundcloud.com bandcamp.com letras.mus.br cifraclub.com.br", genres: "Music",
  },
  {
    name: "Receitas",
    words: "+feijoada +brigadeiro lasanha lasagna macarrao +pasta carbonara sushi ramen taco tacos arroz feijao queijo cheese steak bacon peixe salmon camarao shrimp panela cozido frito assado assar grelhado grilled ingrediente* ingredient* delicious delicioso " +
      "+receita* +recipe* +cozinh* culinari* +cook* +baking +bolo bolos cake* pao paes bread massa molho sauce frango chicken carne bife sobremesa* dessert* chocolate " +
      "churrasco bbq salada* salad* sopa soup pizza* hamburguer* burger* cafe coffee tempero* forno airfryer vegan* chef chefs gastronom* padaria restaurante* restaurant*",
    sites: "tudogostoso.com.br panelinha.com.br allrecipes.com seriouseats.com",
  },
  {
    name: "Jogos",
    words: "+zelda +sims +roblox +skyrim +valorant +tetris +pacman +sonic +sega +atari console consoles gamepad joystick multiplayer metroidvania roguelike souls xadrez chess dungeon* zerei zerando boss " +
      "+jogo jogos jogar jogando +game games +gaming +gameplay +gamer* videogame* playstation ps5 xbox +nintendo +steam +minecraft +fortnite zelda mario pokemon rpg speedrun* " +
      "esport* +unity +unreal +godot boardgame* tabuleiro roblox gta retrogame*",
    sites: "store.steampowered.com itch.io twitch.tv ign.com", genres: "Gaming",
  },
  {
    name: "Tecnologia",
    words: "+git web website* site sites servidor server https http browser navegador* +wifi rede redes network* compilador compiler ruby php wordpress excel planilha* pc pcs setup ram ssd monitor teclado keyboard mouse drone* camera cameras app apps cibersegur* cybersecur* hacker* criptograf* " +
      "+program* +codig* coding +code coder software +developer* desenvolvedor* dev devs frontend backend fullstack +javascript +typescript +python rust java kotlin golang react vue " +
      "angular svelte nodejs css html api apis +github +docker kubernetes +linux terminal sql database framework* tauri electron algoritm* algorithm* debug* webassembly vscode " +
      "claude +chatgpt gpt openai gemini llm llms prompt prompts inteligencia artificial intelligence chatbot* machine neural agents " +
      "tecnolog* technolog* tech celular celulares smartphone* iphone android samsung notebook* laptop* computador* computer* hardware gpu cpu processador* gadget* robo robos robot* windows macos aplicativo* arduino raspberry",
    sites: "github.com gitlab.com stackoverflow.com dev.to npmjs.com crates.io developer.mozilla.org tabnews.com.br openai.com anthropic.com claude.ai huggingface.co theverge.com tecmundo.com.br techcrunch.com wired.com",
    genres: "Science & Technology",
  },
  {
    name: "Ciência e estudos",
    words: "+einstein +newton +darwin +hawking relatividade relativity gravidade gravity galaxia* galax* telescop* estrela stars  atomo* atom atoms molecul* celula cell cells cerebro brain neuronio* neuron* virus bacteria* vacina* vaccine* imunolog* immune dinossauro* dinosaur* fossil fosseis fossils vulcao vulcoes volcano* terremoto* earthquake* clima climate oceanograf* geolog* geograf* teorema* theorem* equac* equation* probabilidade probability laboratorio laboratory cientista* " +
      "+cienci* +scien* +fisica +physic* quantic* quantum +quimica chemistry +biolog* +astronom* espaco planeta* planet* universo universe nasa cosmos evolucao evolution genetica dna " +
      "neurocienc* experimento* experiment* +matematic* math mathematics calculo calculus algebra geometria estatistica " +
      "-aula -aulas -curso -cursos -estudar -estudando -estudo -study* -aprend* -learn* -escola* -school* faculdade universidade enem vestibular prova provas gramatica grammar idioma* ingles english espanhol",
    sites: "khanacademy.org coursera.org udemy.com duolingo.com nature.com nasa.gov arxiv.org",
  },
  {
    name: "Esportes",
    words: "+flamengo +palmeiras +corinthians +vasco +fluminense +gremio +cruzeiro +santos +messi +neymar +pele +ronaldo +cristiano +barcelona +libertadores +brasileirao +copa +uefa +nfl +mma +f1 senna natacao swim* nadar maratona* marathon* atletismo karate judo capoeira skateboard* penalti* goleiro* jogador* player* atleta* athlete* treinador* coach treino* workout* academia gym fitness yoga pilates musculacao corrida running corredor* biceps triceps abdominal alongamento stretching " +
      "+futebol +soccer +football +basquete* +basketball nba +volei volleyball +tenis tennis +surf* skate* skatista* ciclismo cycling campeonato* championship* +olimpi* +olympic* formula ufc luta boxe boxing gol gols jiujitsu",
    sites: "ge.globo.com espn.com espn.com.br", genres: "Sports",
  },
  {
    name: "Vida e viagem",
    words: "deserto* desert* vila vilas village* cidade cidades city cities ilha ilhas island* cabana* cabin cabins +vanlife passaporte passport morar morando mudanca intercambio +vietna +vietnam +tailandia +thailand +australia +canada +egito +egypt +marrocos +morocco +coreia +korea +roma +berlin +berlim +madrid +amsterdam +atacama +nordeste " +
      "+viagem +viagen* +viajar viajand* viajei viajante* +travel* trip trips +turis* +touris* hotel* hostel* aeroporto* airport* mochil* backpack* +nomade* +nomad* roadtrip fronteira* border* pais paises country countries " +
      "+portugal +espanha +spain +italia +italy +franca +france +alemanha +germany +japao +japan +china +india +argentina +chile +peru +bolivia +mexico +patagonia +armenia +quirguistao +turquia +turkey +grecia +islandia +iceland +noruega +africa +europa +europe +viena +vienna +paris +lisboa +londres +london +tokyo " +
      "bicicleta* bike* trilha* hiking acampamento* camping bushcraft surviv* sobreviv* floresta* forest* praia* beach* montanha* mountain* natureza nature jardim jardinagem garden* mudinha* horta sitio roca " +
      "vida vidas life viver vivem vivendo vivo living sonho sonhos dream* feliz felicidade happiness happy solidao lonel* infancia childhood envelhec* aging rotina routine habito* habit* minimalis* proposito purpose " +
      "+burnout +saude +health* mental ansiedade anxiety depress* terapia therapy psicolog* psycholog* sono sleep meditac* meditation dieta diet nutri* " +
      "trabalho* emprego* empregad* carreira* career* job jobs work correria chefe salario demissao demitid* produtividade productivity casa casas home reforma* apartamento familia family casamento namoro interests",
    sites: "airbnb.com booking.com tripadvisor.com tripadvisor.com.br", genres: "Travel & Events|People & Blogs",
  },
  {
    name: "Dinheiro e negócios",
    words: "+dinheiro +money divida dividas debt* juros credito credit banco bank emprestimo* loan* tesouro fundos funds dividendo* dividend* +economia +economy inflac* inflation* freelancer* lucro* profit* salario salary " +
      "+invest* +financ* bolsa stock* acoes +cripto* +crypto* +bitcoin orcamento* budget* renda income +imposto* tax taxes poupanca aposentadoria negocio* business empresa* startup* empreend* entrepreneur* +marketing venda* sales cliente* lideranca leadership",
    sites: "infomoney.com.br linkedin.com",
  },
  {
    name: "Compras e casa",
    words: "+ikea aspirador* vacuum* eletrodomestico* appliance* armario* closet*  colchao colchoes mattress* sofa sofas tapete* cortina* organizar organize faxina lavar mofo mold cozinha kitchen banheiro bathroom quarto bedroom makeover arrumar arrumacao declutter* " +
      "comprar +compras lista mercado supermercado preco* price* oferta* desconto* cupom unboxing loja* moveis furniture decorac* limpeza cleaning organizacao",
    sites: "amazon.com amazon.com.br mercadolivre.com.br shopee.com.br aliexpress.com",
  },
  {
    name: "Cultura",
    words: "+cinema filme filmes film films movie* +kubrick +tarantino +scorsese +hitchcock diretor* serie series documentar* livro livros book books +literatura +literature romance novel resenha* escritor* writer* poesia poet* poema* +nietzsche +platao +plato +socrates +kant +sartre +camus +dostoievski +dostoevsky +kafka +shakespeare +machado +clarice +roma-antiga revoluc* revolution* ditadura* dictator* sovietic* soviet* carnaval folclore folklor* lenda* legend* indigena* indigenous existencial* existential* estoic* stoic* " +
      "+meme memes viral virais +internet youtuber* influencer* influenciador* tiktok geracao generation nostalg* subcultur* cultura* culture* punk emo goth gotico nerd geek tendencia* trend* " +
      "+histori* history historic* guerra* war wars imperio empire medieval +filosof* +philosoph* +niilis* +nihilis* sociedade* society sociolog* antropolog* politic* democracia capitalis* conspir* misterio* mystery mysteries simbol* symbol* masonic macon* religi* mitolog* myth* " +
      "+livro* +book* +leitura* +leitor* reading romance novel* autor* author* escritor* writer* literatur* literature poesia poema* poem* poet* ficcao fiction conto contos ensaio essay canibal* " +
      "+filme* +film films +movie* +cinema* cineast* roteiro* screenplay cena cenas scene* diretor* director* documentar* trailer serie series netflix dvd vhs teatro theater " +
      "noticia* news jornal* reportagem eleicao eleicoes election* entrevista* podcast* humor comedia* comedy piada* joke* parodia* parody mulher mulheres women feminis* photographs",
    sites: "g1.globo.com bbc.com folha.uol.com.br uol.com.br cnn.com cnnbrasil.com.br nytimes.com estadao.com.br imdb.com letterboxd.com goodreads.com skoob.com.br", genres: "News & Politics|Comedy|Entertainment",
  },
];

/** Pontos de cada parte de um cartão. */
export interface Clue { text: string; weight: number; limit?: number }

/** Ajustes medidos com listas de vídeos já separadas à mão. */
export const TUNE = { near: 5, base: 0.38, rival: 0.8, scale: 8, common: 0.4 };

/** `split` devolve as palavras do texto como foram escritas (sem acento) e já cortadas no singular. */
export function topicFinder(split: (text: string) => { word: string; stem: string }[]) {
  const table = TOPICS.map(({ name, words, sites = "", genres = "" }) => {
    const exact = new Map<string, number>(), starts: [string, number][] = [];
    for (const raw of words.split(/\s+/)) {
      const value = raw[0] === "+" ? 2 : raw[0] === "-" ? 0.4 : 1, w = raw.replace(/^[+-]/, "");
      if (w.endsWith("*")) starts.push([w.slice(0, -1), value]);
      else exact.set(w, value);
    }
    return { name, exact, starts, sites: sites.split(" ").filter(Boolean), genres: genres.split("|").filter(Boolean) };
  });
  let examples: number[][] = [], from = -1;
  let memo = new Map<string, number[]>();
  const refresh = () => {
    from = version;
    memo = new Map();
    examples = table.map((t) => [...new Set([...[...t.exact].filter(([, v]) => v >= 1).map(([w]) => find(w)), ...t.starts.filter(([, v]) => v >= 1).flatMap(([s]) => startingWith(s, 4))])].filter((i) => i >= 0));
  };
  /** Pontos de uma palavra em cada assunto. */
  const lookup = (word: string, stem: string): number[] => {
    let points = memo.get(word);
    if (points) return points;
    points = table.map((t) => Math.max(t.exact.get(word) ?? 0, t.exact.get(stem) ?? 0, ...t.starts.map(([s, v]) => (word.startsWith(s) ? v : 0))));
    const i = find(word);
    if (i >= 0) {
      points = points.map((v) => v * (TUNE.common + (1 - TUNE.common) * rarity(i)));
      const sense = examples.map((list) => {
        const top: number[] = Array(TUNE.near).fill(0);
        for (const e of list) { const c = closeness(i, e); if (c > top[0]) { top[0] = c; top.sort((a, b) => a - b); } }
        return Math.max(0, top.reduce((a, b) => a + b, 0) / TUNE.near - TUNE.base);
      });
      // O que combina com vários assuntos diz pouco sobre cada um.
      const rival = [...sense].sort((a, b) => b - a)[2] * TUNE.rival;
      sense.forEach((v, t) => { points![t] += Math.max(0, v - rival) * rarity(i) * TUNE.scale; });
    }
    if (memo.size > 5000) memo.clear();
    memo.set(word, points);
    return points;
  };
  /** Pontos por assunto, do maior para o menor. */
  return (clues: Clue[], host = "", genre = ""): { name: string; score: number }[] => {
    if (from !== version) refresh();
    const score = table.map((t) => (host && t.sites.some((s) => host === s || host.endsWith(`.${s}`)) ? 6 : 0) + (genre && t.genres.includes(genre) ? 3 : 0));
    const seen = new Set<string>();
    for (const { text, weight, limit = Infinity } of [...clues].sort((a, b) => b.weight - a.weight)) {
      const part = table.map(() => 0);
      for (const { word, stem } of split(text)) {
        if (seen.has(stem)) continue;
        seen.add(stem);
        lookup(word, stem).forEach((v, i) => { part[i] += v * weight; });
      }
      const scale = Math.min(1, limit / Math.max(...part, 1e-9));
      part.forEach((v, i) => { score[i] += v * scale; });
    }
    return score.map((s, i) => ({ name: table[i].name, score: s })).filter((t) => t.score > 0).sort((a, b) => b.score - a.score);
  };
}
