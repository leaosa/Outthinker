import { describe, expect, it } from "vitest";
import { emptyDoc, contentsOf, groupOf, membersOf, newNote, newStroke, newText, newVideo, placeInGroup, renameGroup, shownW, toggleFold, type Doc, type Item } from "../src/model";
import { heightOf, strokeHeight } from "../src/model";
import { pose, spin, trim, turn } from "../src/pose";
import { landing, spot, tidy, tidyInside, type Height } from "../src/tidy";

const height: Height = (o, w) => (o.type === "video" ? (w * 9) / 16 + 70 + o.why.length : o.type === "note" ? 50 + o.text.length : 80);
/** Quadro bagunçado, sempre o mesmo para a mesma semente. */
function mess(seed: number, videos = 40): Doc {
  let s = seed;
  const rnd = (n: number) => (s = (s * 48271) % 2147483647) % n;
  const d = emptyDoc();
  [614, 300, 900, 614, 580].forEach((w, i) => d.groups.push({ id: `g${i}`, name: "", color: "roxo", x: i * 1000, y: rnd(300), w, h: 500 }));
  for (let i = 0; i < videos; i++) d.items.push(newVideo(`video${String(i).padStart(6, "0")}`, { placed: i % 7 !== 6, x: rnd(5000), y: rnd(1800), w: 160 + rnd(400), why: "x".repeat(rnd(160)) }));
  for (let i = 0; i < 9; i++) d.items.push(newNote({ text: "x".repeat(rnd(200)), x: rnd(5000), y: rnd(1800), placed: true }));
  return d;
}
const box = (o: Item) => ({ id: o.id, x: o.x, y: o.y, w: o.w, h: height(o, o.w) });
const boxes = (d: Doc) => d.items.filter((o) => o.placed).map(box);
const apart = (list: { x: number; y: number; w: number; h: number }[]) =>
  list.every((a, i) => list.slice(i + 1).every((b) => a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y));

describe("organizar", () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])("bagunça %i: nada se sobrepõe, ninguém troca de grupo, e repetir não muda nada", (seed) => {
    const d = mess(seed);
    const members = () => d.groups.map((g) => [g.id, membersOf(d, g).map((o) => o.id).sort()]).sort();
    const before = members(), inbox = structuredClone(d.items.filter((o) => !o.placed));
    tidy(d, height);
    expect(members()).toEqual(before);
    expect(apart(boxes(d))).toBe(true);
    const grouped = before.flat(2);
    expect(apart([...d.groups, ...boxes(d).filter((b) => !grouped.includes(b.id))])).toBe(true);
    expect(d.items.filter((o) => !o.placed)).toEqual(inbox);
    const once = JSON.stringify(d);
    tidy(d, height);
    expect(JSON.stringify(d)).toBe(once);
  });

  it("numa coluna, um texto sem quebra de linha volta a quebrar; solto, fica como está", () => {
    const d = emptyDoc(), inner = newText({ wrap: false, placed: true, x: 17, y: 60 }), loose = newText({ wrap: false, placed: true, x: 900, y: 60 });
    d.groups.push({ id: "g", name: "", color: "roxo", x: 0, y: 0, w: 460, h: 300 });
    d.items.push(inner, loose);
    tidyInside(d, height);
    expect([inner.wrap, loose.wrap]).toEqual([true, false]);
    tidy(d, height);
    expect(loose.wrap).toBe(true);
  });

  it("cartão solto num grupo entra nele, e o grupo cresce para caber", () => {
    const d = mess(3);
    tidy(d, height);
    const g = d.groups[0], v = d.items.find((o) => o.placed && groupOf(d, o) !== g)!, n = membersOf(d, g).length;
    Object.assign(v, { x: g.x + 40, y: g.y + 70 });
    tidy(d, height);
    expect(membersOf(d, g)).toHaveLength(n + 1);
    for (const m of membersOf(d, g)) expect(m.y + height(m, m.w)).toBeLessThanOrEqual(g.y + g.h);
  });

  it("o desenho em cima de um cartão vai com ele; quadro vazio não quebra", () => {
    const d = emptyDoc();
    tidy(d, height);
    const v = newVideo("aaaaaaaaaaa", { placed: true, x: 700, y: 900 });
    const s = newStroke([{ points: [[750, 940], [770, 960]], color: "#000", size: 2, brush: "caneta" }]);
    const dx = s.x - v.x, dy = s.y - v.y;
    d.items.push(v, s);
    tidy(d, height);
    expect(v).toMatchObject({ x: 0, y: 0 });
    expect(s).toMatchObject({ x: dx, y: dy });
  });

  it("desenhos soltos vão juntos para baixo, sem cobrir nada nem se separar", () => {
    const d = mess(5), line = (x: number, y: number) => newStroke([{ points: [[x, y], [x + 60, y + 30]], color: "#000", size: 2, brush: "caneta" }]);
    const a = line(-900, -900), b = line(-850, -880), dx = b.x - a.x, dy = b.y - a.y;
    d.items.push(a, b);
    tidy(d, height);
    expect([b.x - a.x, b.y - a.y]).toEqual([dx, dy]);
    for (const o of [...d.groups, ...boxes(d).filter((o) => o.id !== a.id && o.id !== b.id)]) expect(a.y).toBeGreaterThanOrEqual(o.y + o.h);
    const once = JSON.stringify(d);
    tidy(d, height);
    expect(JSON.stringify(d)).toBe(once);
  });
});

describe("só dentro dos grupos", () => {
  const spread = (seed: number) => { const d = mess(seed); tidy(d, height); d.groups.forEach((g, i) => { for (const o of [g, ...membersOf(d, g)]) { o.x += i * 40; o.y += i * 900; } }); return d; };
  it.each([1, 2, 3, 4, 5, 6])("quadro %i: arruma por dentro, não troca ninguém de grupo, e repetir não muda nada", (seed) => {
    const d = spread(seed), g = d.groups[1];
    membersOf(d, g).forEach((o, i) => { o.x += (i % 3) * 9; o.y += (i % 2) * 13; });
    const who = () => d.groups.map((g) => membersOf(d, g).map((o) => o.id).sort()), before = who();
    tidyInside(d, height);
    expect(who()).toEqual(before);
    expect(apart(boxes(d).filter((b) => membersOf(d, g).some((o) => o.id === b.id)))).toBe(true);
    const once = JSON.stringify(d);
    tidyInside(d, height);
    expect(JSON.stringify(d)).toBe(once);
  });

  const card = (id: string, x: number, y: number) => newVideo(id.padEnd(11, "x"), { id, placed: true, x, y });
  it("o que está solto e os outros grupos não saem do lugar", () => {
    const d = emptyDoc(), a = card("a", 40, 200), b = card("b", 60, 390), loose = card("solto", 903, 77), note = newNote({ text: "oi", placed: true, x: 1207, y: 31, rot: 8 });
    d.groups.push({ id: "g", name: "", color: "roxo", x: 0, y: 0, w: 460, h: 700 }, { id: "h", name: "", color: "azul", x: 0, y: 833, w: 301, h: 200 });
    d.items.push(a, b, loose, note);
    const still = structuredClone([d.groups, loose, note]);
    tidyInside(d, height);
    expect(d.groups[0].h).toBe(b.y + Math.round(height(b, b.w)) + 17); // só a altura acompanha o conteúdo
    (still[0] as typeof d.groups)[0].h = d.groups[0].h;
    expect([d.groups, loose, note]).toEqual(still);
    expect([a, b].map((o) => [o.x, o.y])).toEqual([[17, 47], [17, 247]]); // na coluna em que estavam
  });

  it("grupo estreitado refaz as colunas e continua com os mesmos cartões", () => {
    const d = emptyDoc(), items = ["a", "b", "c"].map((id, i) => card(id, 17 + (i % 2) * 220, 47 + (i >> 1) * 210)), below = { id: "h", name: "", color: "azul", x: 0, y: 500, w: 460, h: 200 };
    d.groups.push({ id: "g", name: "", color: "roxo", x: 0, y: 0, w: 220, h: 300 }, below);
    d.items.push(...items, card("z", 17, 547));
    for (const o of items) o.in = "g"; // como a borda arrastada deixa
    tidyInside(d, height);
    expect(items.map((o) => o.x)).toEqual([17, 17, 17]);
    expect([membersOf(d, d.groups[0]).length, membersOf(d, below).length]).toEqual([3, 1]);
    expect(below.y).toBe(d.groups[0].h + 20);
  });

  it("grupo que cresce empurra só o que ele cobriria, sem puxar para dentro", () => {
    const d = emptyDoc(), under = card("embaixo", 20, 320), aside = card("lado", 600, 320);
    d.groups.push({ id: "g", name: "", color: "roxo", x: 0, y: 0, w: 460, h: 300 });
    d.items.push(...[0, 1, 2, 3, 4].map((i) => card(`v${i}`, 20 + (i % 2) * 200, 50 + i * 30)), under, aside);
    tidyInside(d, height);
    const [g] = d.groups;
    expect(membersOf(d, g)).toHaveLength(5);
    expect(under.y).toBe(g.y + g.h + 20);
    expect([under.x, aside.x, aside.y]).toEqual([20, 600, 320]);
  });
});

describe("grupo dentro de grupo", () => {
  /** Oito grupos aninhados ao acaso, com cartões em todos. */
  function nest(seed: number): Doc {
    let s = seed;
    const rnd = (n: number) => (s = (s * 48271) % 2147483647) % n, d = emptyDoc();
    for (let i = 0; i < 8; i++) {
      const g = { id: `g${i}`, name: "", color: "roxo", x: i * 1500, y: 0, w: [220, 460, 700][rnd(3)], h: 140 };
      d.groups.push(g);
      if (i && rnd(3)) placeInGroup(d, g, d.groups[rnd(i)]);
    }
    for (let i = 0; i < 24; i++) { const o = newVideo(`v${i}`.padEnd(11, "x"), { id: `v${i}`, why: "x".repeat(rnd(120)) }); d.items.push(o); placeInGroup(d, o, d.groups[rnd(8)]); }
    d.items.push(newNote({ id: "solta", text: "oi", placed: true, x: -400, y: 50 }));
    return d;
  }
  const homes = (d: Doc) => Object.fromEntries([...d.groups, ...d.items].map((n) => [n.id, groupOf(d, n)?.id ?? ""]));
  const same = (d: Doc) => d.groups.map((g) => [...d.groups.filter((o) => groupOf(d, o) === g), ...membersOf(d, g).map(box)].map(({ x, y, w, h }) => ({ x, y, w, h })));
  const arrange = { "no automático": (d: Doc) => tidy(d, height), "só por dentro": (d: Doc) => tidyInside(d, height) };

  describe.each(Object.entries(arrange))("%s", (_, run) => {
    it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])("árvore %i: cada um fica no seu grupo, cabe nele, nada se sobrepõe, e repetir não muda nada", (seed) => {
      const d = nest(seed), before = homes(d);
      run(d);
      expect([...d.groups, ...d.items].filter((n) => n.in !== undefined)).toEqual([]);
      expect(homes(d)).toEqual(before);
      expect(same(d).every(apart)).toBe(true);
      expect(apart(d.groups.filter((g) => !groupOf(d, g)))).toBe(true);
      for (const o of d.items.filter((o) => groupOf(d, o))) { const g = groupOf(d, o)!, b = box(o); expect(b.x >= g.x && b.x + b.w <= g.x + g.w && b.y + b.h <= g.y + g.h).toBe(true); }
      const once = JSON.stringify(d);
      run(d);
      expect(JSON.stringify(d)).toBe(once);
    });

    it.each([1, 2, 3, 4, 5, 6])("árvore %i: minimizar esconde o que está dentro, e abrir devolve tudo", (seed) => {
      const d = nest(seed), before = homes(d), g = d.groups.find((g) => !groupOf(d, g) && d.groups.some((o) => groupOf(d, o) === g)) ?? d.groups[0];
      run(d);
      const inner = contentsOf(d, g).map((n) => n.id).sort(), child = d.groups.find((o) => groupOf(d, o) === g);
      if (child) { toggleFold(d, child); run(d); }
      toggleFold(d, g);
      run(d);
      expect(g.h).toBe(47);
      expect([...d.groups, ...d.items].filter((n) => n.in).map((n) => n.id).sort()).toEqual(inner);
      expect(homes(d)).toEqual(before);
      // Sobrevive a salvar, a mudar de lugar e a receber mais um cartão.
      const e = JSON.parse(JSON.stringify(d)) as Doc, again = e.groups.find((o) => o.id === g.id)!;
      for (const n of [again, ...contentsOf(e, again)]) { n.x += 90000; n.y += 40; }
      e.items.push(newNote({ id: "nova", text: "oi", placed: true, x: again.x + 60, y: again.y + 5, w: 100 }));
      run(e);
      expect(homes(e).nova).toBe(g.id);
      toggleFold(e, again);
      run(e);
      if (child) { toggleFold(e, e.groups.find((o) => o.id === child.id)!); run(e); }
      expect([...e.groups, ...e.items].filter((n) => n.in !== undefined)).toEqual([]);
      expect(homes(e)).toEqual({ ...before, nova: g.id });
      expect(same(e).every(apart)).toBe(true);
    });
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])("árvore %i: abrir e minimizar não tira o grupo do lugar", (seed) => {
    for (const run of [(d: Doc, folding = false) => tidy(d, height, 2.4, folding), (d: Doc) => tidyInside(d, height)]) {
      const d = nest(seed);
      run(d);
      for (const g of [...d.groups, ...d.groups]) {
        if (g.in) continue; // escondido num minimizado
        const up = groupOf(d, g) ?? { x: 0, y: 0 }, at = [g.x - up.x, g.y - up.y];
        toggleFold(d, g);
        run(d, true);
        expect([g.x - up.x, g.y - up.y]).toEqual(at);
        expect(apart(d.groups.filter((o) => !groupOf(d, o)))).toBe(true);
      }
    }
  });

  it("abrir de novo empurra o que ocupou o lugar", () => {
    const d = emptyDoc(), g = { id: "g", name: "", color: "roxo", x: 0, y: 0, w: 460, h: 400 };
    d.groups.push(g);
    toggleFold(d, g);
    tidyInside(d, height);
    const o = newNote({ text: "oi", placed: true, x: 30, y: 120 });
    d.items.push(o);
    tidyInside(d, height);
    expect(o.y).toBe(120);
    toggleFold(d, g);
    tidyInside(d, height);
    expect([g.h, o.y, groupOf(d, o)]).toEqual([400, 420, null]);
  });
});

it("minimizar um grupo de dentro não deixa um vazio no de fora", () => {
  const d = emptyDoc(), group = (id: string) => ({ id, name: "", color: "roxo", x: 0, y: 0, w: 460, h: 200 });
  d.groups.push(group("fora"), group("dentro"));
  placeInGroup(d, d.groups[1], d.groups[0]);
  for (let i = 0; i < 8; i++) { const v = newVideo(`v${i}`.padEnd(11, "x")); d.items.push(v); placeInGroup(d, v, d.groups[1]); }
  tidyInside(d, height);
  const [out, inner] = d.groups, was = { out: out.h, inner: inner.h };
  toggleFold(d, inner);
  tidyInside(d, height);
  expect(was.out - out.h).toBe(Math.min(was.inner - 47, was.out - 111));
  toggleFold(d, inner);
  tidyInside(d, height);
  expect([out.h, inner.h]).toEqual([was.out, was.inner]);
});

describe("mexer à mão dentro de um grupo", () => {
  /** Três colunas com quatro cartões cada: a0..a3, b0..b3, c0..c3. */
  const board = () => {
    const d = emptyDoc();
    d.groups.push({ id: "g", name: "", color: "roxo", x: 0, y: 0, w: 700, h: 900 });
    ["a", "b", "c"].forEach((k, c) => [0, 1, 2, 3].forEach((i) => d.items.push(newNote({ id: k + i, text: "x".repeat(((i * 7 + c * 3) % 5) * 30), x: 17 + c * 227, y: 47 + i * 200, placed: true }))));
    tidyInside(d, height);
    return d;
  };
  const cols = (d: Doc) => [0, 1, 2].map((c) => d.items.filter((o) => Math.round((o.x - 17) / 227) === c).sort((p, q) => p.y - q.y).map((o) => o.id).join(" "));
  const at = (d: Doc, id: string) => d.items.find((o) => o.id === id)!;
  /** Solta o cartão com o canto em x, y. */
  const drop = (d: Doc, id: string, x: number, y: number) => {
    const o = at(d, id), rest = structuredClone(d);
    rest.items = rest.items.filter((i) => i.id !== id);
    tidyInside(rest, height);
    Object.assign(o, { x, y });
    const { key: _, ...to } = landing(d, rest, o, d.groups[0], height);
    Object.assign(o, to, { in: "g" });
    tidyInside(d, height);
  };

  it("soltar no mesmo lugar não muda nada", () => {
    for (const { id } of board().items) { const d = board(), was = JSON.stringify(cols(d)); drop(d, id, at(d, id).x, at(d, id).y); expect(JSON.stringify(cols(d))).toBe(was); }
  });

  it("trocar de coluna só mexe nas duas colunas", () => {
    const d = board(), c = JSON.stringify(d.items.filter((o) => o.id[0] === "c"));
    drop(d, "a1", at(d, "b2").x + 15, at(d, "b2").y - 20);
    expect(cols(d)).toEqual(["a0 a2 a3", "b0 b1 a1 b2 b3", "c0 c1 c2 c3"]);
    expect(JSON.stringify(d.items.filter((o) => o.id[0] === "c"))).toBe(c);
    expect(apart(boxes(d))).toBe(true);
  });

  it("descer e subir na mesma coluna", () => {
    const d = board();
    drop(d, "a0", 17, at(d, "a2").y + 40);
    expect(cols(d)[0]).toBe("a1 a2 a0 a3");
    drop(d, "a3", 17, 50);
    expect(cols(d)[0]).toBe("a3 a1 a2 a0");
    drop(d, "a3", 17, 5000);
    expect(cols(d)[0]).toBe("a1 a2 a0 a3");
  });

  it("quem chega sem lugar escolhido vai para a coluna mais curta", () => {
    const d = board(), o = newNote({ id: "n", text: "", placed: true });
    for (const id of ["b2", "b3"]) d.items.splice(d.items.indexOf(at(d, id)), 1);
    d.items.push(o);
    placeInGroup(d, o, d.groups[0]);
    tidyInside(d, height);
    expect(cols(d)[1]).toBe("b0 b1 n");
    expect(JSON.stringify(d)).not.toContain("flow");
  });
});

describe("altura do grupo", () => {
  const board = () => {
    const d = emptyDoc();
    d.groups.push({ id: "g", name: "", color: "roxo", x: 0, y: 0, w: 220, h: 900 }, { id: "v", name: "", color: "azul", x: 600, y: 0, w: 220, h: 500 });
    d.items.push(...["a", "b"].map((id, i) => newNote({ id, text: "", x: 17, y: 60 + i * 200, placed: true })));
    tidyInside(d, height);
    return d;
  };
  it("encolhe e cresce com o que tem dentro; vazio, fica do tamanho desenhado", () => {
    const d = board(), [g, empty] = d.groups;
    expect([g.h, empty.h]).toEqual([47 + 50 + 14 + 50 + 17, 500]);
    (d.items[1] as { text: string }).text = "x".repeat(100);
    tidyInside(d, height);
    expect(g.h).toBe(278);
    d.items.pop();
    tidyInside(d, height);
    expect(g.h).toBe(47 + 50 + 17);
  });
  it("arrastando não encolhe", () => {
    const d = board();
    d.groups[0].h = 600;
    tidyInside(d, height, true);
    expect(d.groups[0].h).toBe(600);
  });
  it("um desenho no fundo do grupo continua dentro dele", () => {
    const d = board(), s = newStroke([{ points: [[40, 400, 0.5], [100, 430, 0.5]], color: "#000", size: 3, brush: "caneta" }]);
    d.groups[0].h = 700;
    d.items.push(s);
    tidyInside(d, height);
    const once = JSON.stringify(d);
    expect(d.groups[0].h).toBeGreaterThanOrEqual(430);
    tidyInside(d, height);
    expect(JSON.stringify(d)).toBe(once);
  });
});

describe("altura escolhida", () => {
  const own: Height = (o, w) => (o.type === "stroke" ? strokeHeight(o, w) : Math.max(o.h ?? 0, height(o, w)));
  const board = () => {
    const d = emptyDoc();
    d.groups.push({ id: "g", name: "", color: "roxo", x: 0, y: 0, w: 460, h: 300 });
    d.items.push(newNote({ id: "a", text: "a", x: 17, y: 60, w: 206, h: 200, placed: true }), newNote({ id: "b", text: "b", x: 17, y: 270, w: 206, placed: true }));
    return d;
  };
  it.each([["solto", tidyInside], ["automático", tidy]])("%s: o cartão a mantém, o de baixo desce, e o grupo respeita a dele", (_, arrange) => {
    const d = board(), [g] = d.groups, [a, b] = d.items;
    arrange(d, own);
    expect(a.h).toBe(200);
    expect(b.y).toBeGreaterThanOrEqual(a.y + 200);
    const fit = g.h;
    g.tall = fit + 150;
    arrange(d, own);
    expect(g.h).toBe(fit + 150);
    a.h = 600; // o conteúdo passa da altura escolhida: nada fica cortado
    arrange(d, own);
    expect(g.h).toBeGreaterThan(fit + 300);
    a.h = 200;
    arrange(d, own);
    expect(g.h).toBe(fit + 150);
  });
  it("um desenho estreitado pela coluna mantém a forma, e um texto nunca pede menos que o conteúdo", () => {
    const d = board(), s = Object.assign(newStroke([{ points: [[30, 100, 0.5], [400, 200, 0.5]], color: "#000", size: 4, brush: "caneta" }]), { w: 400, h: 100, flow: true, in: "g" });
    d.items.push(s);
    tidyInside(d, own);
    expect(s.w).toBeLessThan(400);
    expect(s.w / s.h!).toBeCloseTo(4, 0);
    const long = newNote({ text: "x".repeat(500), h: 40 });
    expect(heightOf(long)).toBe(heightOf({ ...long, h: undefined }));
  });
});

describe("largura escolhida", () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])("quadro %i: fica como está no grupo e no automático, ocupa as colunas que precisa e não cobre ninguém", (seed) => {
    const d = mess(seed, 120);
    tidy(d, height);
    const g = d.groups.find((o) => o.w > 500 && membersOf(d, o).length > 2)!, [a, b] = membersOf(d, g), loose = d.items.find((o) => o.placed && !groupOf(d, o))!;
    Object.assign(a, { w: 40, wide: true });
    Object.assign(b, { w: 300, wide: true });
    Object.assign(loose, { w: 320, wide: true });
    for (const run of [tidyInside, tidy]) {
      run(d, height);
      expect([a.w, b.w, loose.w]).toEqual([40, 300, 320]);
      if (run === tidy) expect(apart(boxes(d))).toBe(true);
      expect(apart(membersOf(d, g).map(box))).toBe(true);
      const once = JSON.stringify(d);
      run(d, height);
      expect(JSON.stringify(d)).toBe(once);
    }
    Object.assign(b, { w: 5000, in: g.id });
    tidyInside(d, height);
    expect(b.x + b.w).toBeLessThanOrEqual(g.x + g.w);
  });
});

describe("posto à mão vale mais que a grade", () => {
  const note = (id: string, x: number, y: number, extra = {}) => newNote({ id, text: "", x, y, w: 206, placed: true, ...extra });
  const board = (w = 460) => {
    const d = emptyDoc();
    d.groups.push({ id: "g", name: "", color: "roxo", x: 0, y: 0, w, h: 300 });
    d.items.push(...["a", "b", "c", "d"].map((id, i) => note(id, 17 + (i % 2) * 220, 60 + (i >> 1) * 70)));
    tidyInside(d, height);
    return d;
  };
  const at = (d: Doc, id: string) => d.items.find((o) => o.id === id)!;
  const drop = (d: Doc, id: string, x: number, y: number, run: (d: Doc) => void = (d) => tidyInside(d, height), home = true) => {
    const o = at(d, id), rest = structuredClone(d);
    rest.items = rest.items.filter((i) => i.id !== id);
    if (home) tidyInside(rest, height);
    const s = spot(d, rest, { ...o, x, y }, home ? d.groups[0] : null, height);
    for (const m of s.mates) Object.assign(at(d, m), { x: at(rest, m).x, y: at(rest, m).y, own: true });
    Object.assign(o, { x: s.x, y: s.y, in: home ? "g" : "" }, s.own && { own: true, drop: true });
    run(d);
    return s;
  };

  it("uma fileira única: cada um encosta do lado, o grupo alarga, e nada desfaz", () => {
    const d = board();
    drop(d, "c", 380, 50); // em cima da metade de b: vai para o lado
    drop(d, "d", 600, 52);
    expect(["a", "b", "c", "d"].map((id) => at(d, id).y)).toEqual([47, 47, 47, 47]);
    expect(["a", "b", "c", "d"].map((id) => at(d, id).x)).toEqual([17, 237, 457, 677]);
    expect([d.groups[0].w, d.groups[0].base]).toEqual([677 + 206 + 17, 460]);
    expect(membersOf(d, d.groups[0])).toHaveLength(4);
    const once = JSON.stringify(d);
    tidyInside(d, height);
    expect(JSON.stringify(d)).toBe(once);
    for (let i = 0; i < 2; i++) tidy(d, height);
    expect(new Set(["a", "b", "c", "d"].map((id) => at(d, id).y)).size).toBe(1);
    for (const o of d.items) delete o.own;
    tidyInside(d, height);
    expect(d.groups[0].base).toBeUndefined();
    expect(apart(boxes(d))).toBe(true);
  });

  it("num espaço vazio fica onde caiu; na própria vaga ou em cima de um cartão, entra na grade", () => {
    const d = board();
    drop(d, "d", 237, 300);
    expect(at(d, "d")).toMatchObject({ x: 237, y: 300, own: true });
    const e = board();
    expect(drop(e, "d", 245, 120).own).toBe(false);
    expect(at(e, "d")).toMatchObject({ x: 237, y: 111 });
    expect(drop(e, "d", 20, 60).own).toBe(false);
    expect(at(e, "d").x).toBe(17);
  });

  it("a grade desvia, e um cartão que cresce empurra sem cobrir", () => {
    const d = board();
    d.items.push(note("m", 100, 90, { own: true }));
    tidyInside(d, height);
    expect(at(d, "m")).toMatchObject({ x: 100, y: 90 });
    expect(apart(boxes(d))).toBe(true);
    d.items.push(note("n", 100, 160, { own: true }));
    (at(d, "m") as { text: string }).text = "x".repeat(100);
    tidyInside(d, height);
    expect(at(d, "m").y).toBe(90);
    expect(at(d, "n").y).toBe(90 + 150 + 14);
    expect(apart(boxes(d))).toBe(true);
  });

  it("solto no quadro com Organizar ligado: a fileira fica", () => {
    const d = emptyDoc();
    d.auto = true;
    for (let i = 0; i < 9; i++) d.items.push(note(`v${i}`, i, i));
    const run = (d: Doc) => tidy(d, height);
    run(d);
    at(d, "v0").own = true;
    Object.assign(at(d, "v0"), { x: 1500, y: 900 });
    run(d);
    drop(d, "v5", 1700, 905, run, false);
    expect(at(d, "v5")).toMatchObject({ x: 1740, y: 900 });
    for (let i = 0; i < 3; i++) run(d);
    expect([at(d, "v0"), at(d, "v5")].map((o) => [o.x, o.y])).toEqual([[1500, 900], [1740, 900]]);
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])("bagunça %i com um terço à mão: nada se sobrepõe, ninguém troca de grupo, e repetir não muda nada", (seed) => {
    for (const run of [(d: Doc) => tidy(d, height), (d: Doc) => tidyInside(d, height)]) {
      const d = mess(seed);
      run(d);
      d.items.forEach((o, i) => { if (o.placed && i % 3 === 0) { o.own = true; const g = groupOf(d, o); if (g) { o.in = g.id; o.x += 31 * (i % 5); o.y += 57 * (i % 4); } } });
      d.groups[1].own = true;
      const who = () => d.groups.map((g) => membersOf(d, g).map((o) => o.id).sort()), before = who();
      run(d);
      expect(who()).toEqual(before);
      for (const g of d.groups) expect(apart(membersOf(d, g).map(box))).toBe(true);
      for (const g of d.groups) for (const b of membersOf(d, g).map(box)) expect(b.x >= g.x && b.x + b.w <= g.x + g.w && b.y + b.h <= g.y + g.h).toBe(true);
      expect(apart(d.groups)).toBe(true);
      const once = JSON.stringify(d);
      run(d);
      expect(JSON.stringify(d)).toBe(once);
    }
  });
});

describe("minimizado, o grupo tem o tamanho do nome", () => {
  /** Um grupo minimizado de 460 com uma nota ao lado do nome, dentro da largura que ele tem aberto. */
  const beside = (rot?: number) => {
    const d = emptyDoc(), g = { id: "g", name: "Vida", color: "roxo", x: 0, y: 0, w: 460, h: 400, ...(rot && { rot }) }, inner = newNote({ id: "dentro", text: "oi", placed: true, x: 20, y: 60 });
    d.groups.push(g);
    d.items.push(inner);
    tidyInside(d, height);
    const at = [g.x, g.y];
    toggleFold(d, g);
    tidyInside(d, height);
    const o = newNote({ id: "ao lado", text: "oi", placed: true, x: g.x + 200, y: g.y + 5 });
    if (!rot) d.items.push(o);
    return { d, g, o, at };
  };
  it("a nota ao lado não é dele nem sai do lugar, e abrir a empurra sem mover o grupo", () => {
    const { d, g, o, at } = beside();
    tidyInside(d, height);
    expect([shownW(g) < 200, g.w, o.x, o.y, groupOf(d, o)]).toEqual([true, 460, 200, 5, null]);
    toggleFold(d, g);
    tidyInside(d, height);
    expect([g.x, g.y, g.w]).toEqual([...at, 460]);
    expect(o.y).toBeGreaterThanOrEqual(g.y + g.h);
    expect(membersOf(d, g).map((n) => n.id)).toEqual(["dentro"]);
  });
  it("um nome mais comprido não engole a nota ao lado", () => {
    const { d, g, o } = beside();
    renameGroup(d, g, "Um nome bem mais comprido que antes");
    tidyInside(d, height);
    expect([groupOf(d, o), o.in]).toEqual([null, undefined]);
    expect(o.y).toBeGreaterThanOrEqual(g.h);
  });
  it("nunca passa da largura que tem aberto", () => {
    const { g } = beside();
    g.name = "x".repeat(200);
    expect(shownW(g)).toBe(460);
  });
  it("gira em volta do nome, e abre com o nome no mesmo canto", () => {
    const { d, g } = beside();
    const shown = () => { const p = trim(pose(g, []), shownW(g)); return [p.x + p.w / 2, p.y + p.h / 2]; };
    const [x, y] = shown();
    turn(g, 40, contentsOf(d, g));
    expect(shown()[0]).toBeCloseTo(x);
    expect(shown()[1]).toBeCloseTo(y);
    const corner = () => spin(g, { x: g.x + g.w / 2, y: g.y + g.h / 2 }, 40), was = corner();
    toggleFold(d, g);
    tidyInside(d, height);
    expect(corner().x).toBeCloseTo(was.x);
    expect(corner().y).toBeCloseTo(was.y);
    expect(membersOf(d, g).map((n) => n.id)).toEqual(["dentro"]);
  });
});

describe("tamanho escolhido do grupo", () => {
  it.each([1, 2, 3, 4, 5, 6])("quadro %i: fica exato no automático e dentro de outro grupo, sem cobrir ninguém", (seed) => {
    const d = mess(seed, 80);
    tidy(d, height);
    const [g, out] = [...d.groups].sort((a, b) => membersOf(d, a).length - membersOf(d, b).length || b.w - a.w);
    Object.assign(g, { w: 333, tall: 900, wide: true });
    placeInGroup(d, g, out);
    const lone = d.groups.find((o) => o !== g && o !== out)!;
    Object.assign(lone, { w: 517, wide: true });
    for (const run of [tidy, tidyInside]) {
      run(d, height);
      expect([g.w, g.h >= 900, lone.w, groupOf(d, g)?.id]).toEqual([333, true, 517, out.id]);
      expect(apart(d.groups.filter((o) => o !== g))).toBe(true);
      expect(apart([g, ...membersOf(d, out).map(box)])).toBe(true);
      const once = JSON.stringify(d);
      run(d, height);
      expect(JSON.stringify(d)).toBe(once);
    }
  });

  it("um item mais largo que o grupo faz o grupo acompanhar, e ele volta ao normal depois", () => {
    const d = emptyDoc(), g = { id: "g", name: "", color: "roxo", x: 0, y: 0, w: 460, h: 300 }, n = newNote({ text: "a", w: 800, wide: true });
    d.groups.push(g); d.items.push(n);
    placeInGroup(d, n, g);
    tidyInside(d, height);
    expect([n.w, g.w]).toEqual([800, 834]);
    n.w = 100;
    tidyInside(d, height);
    expect([n.w, g.w]).toEqual([100, 460]);
  });
});
