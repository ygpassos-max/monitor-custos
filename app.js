{
// ============================================================
// Monitor de Custos Perecíveis — app estático (GitHub Pages)
// Dados de mercado: data/mercado.json (gerado pelo robô)
// Cotações: ficam só no navegador + arquivos Excel exportados
// ============================================================

const PRODUTOS = [
  { id: "file-de-peito", nome: "Filé de Peito", cat: "Aves", ref: "frango" },
  { id: "sobrecoxa", nome: "Sobrecoxa", cat: "Aves", ref: "frango" },
  { id: "alcatra", nome: "Alcatra", cat: "Bovino", ref: "boi" },
  { id: "contra-file", nome: "Contra Filé", cat: "Bovino", ref: "boi" },
  { id: "coxao-mole", nome: "Coxão Mole", cat: "Bovino", ref: "boi" },
  { id: "dianteiro", nome: "Dianteiro", cat: "Bovino", ref: "boi" },
  { id: "carre-suino", nome: "Carré Suíno", cat: "Suíno", ref: "suino" },
  { id: "banana", nome: "Banana", cat: "FLV", ref: "banana" },
  { id: "batata", nome: "Batata", cat: "FLV", ref: "batata" },
  { id: "cebola", nome: "Cebola", cat: "FLV", ref: "cebola" },
  { id: "maca-gala", nome: "Maçã Gala", cat: "FLV", ref: "maca" },
  { id: "ovos-20", nome: "Ovos c/20", cat: "FLV", ref: "ovo" },
  { id: "tomate", nome: "Tomate", cat: "FLV", ref: "tomate" },
];
const CATS = ["Bovino", "Aves", "Suíno", "FLV"];
const BANDEIRAS = ["Bretas", "GBarbosa - BA", "GBarbosa - SE", "Giga", "Prezunic"];
const FORNECEDORES = {
  Aves: ["BRF", "Seara", "SSA", "Genérico"],
  Bovino: ["JBS", "Minerva", "Marfrig", "Genérico"],
  Suíno: ["BRF", "Seara", "Genérico"],
  FLV: ["Distribuidor", "Produtor", "Importação", "Granja Faria", "Mantiqueira"],
};
const PRIORIDADE_FONTE = ["cepea", "ceagesp", "manual"];
const DIA = 864e5;
const PROD = Object.fromEntries(PRODUTOS.map((p) => [p.id, p]));

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const nf = (d) => new Intl.NumberFormat("pt-BR", { minimumFractionDigits: d, maximumFractionDigits: d });
const N2 = nf(2), N1 = nf(1);
const num = (v, d = 2) => (v == null || !isFinite(v) ? "–" : (d === 1 ? N1 : d === 2 ? N2 : nf(d)).format(v));
const pct = (v, d = 1) => (v == null || !isFinite(v) ? "–" : (v > 0 ? "+" : "") + num(v * 100, d) + "%");
const pp = (v) => (v == null || !isFinite(v) ? "–" : (v > 0 ? "+" : "") + num(v * 100, 1) + " p.p.");
const cls = (v, lim = 0.005) => (v == null ? "flat" : v > lim ? "up" : v < -lim ? "down" : "flat");
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
const ms = (s) => Date.parse(s + "T00:00:00Z");
const br = (s) => (s ? s.slice(8, 10) + "/" + s.slice(5, 7) + "/" + s.slice(0, 4) : "–");
const hojeISO = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
const parseNum = (s) => {
  if (s == null) return null;
  if (typeof s === "number") return isFinite(s) ? s : null;
  let t = String(s).replace(/R\$|\s/g, "");
  if (!t) return null;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  const v = Number(t);
  return isFinite(v) ? v : null;
};
const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const mean = (a) => { const b = a.filter((x) => x != null && isFinite(x)); return b.length ? b.reduce((s, x) => s + x, 0) / b.length : null; };
const median = (a) => { const b = a.filter((x) => x != null && isFinite(x)).sort((x, y) => x - y); if (!b.length) return null; const m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };

function toast(msg) {
  const t = $("#toast"); t.textContent = msg; t.style.display = "block";
  clearTimeout(toast.h); toast.h = setTimeout(() => (t.style.display = "none"), 3200);
}

// ---------- armazenamento local (com tolerância a falhas) ----------
const store = {
  get(k, def) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : def; } catch { return def; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } },
};
let COT = store.get("mc_cotacoes", []);
const CFG = Object.assign({ tol: 2, janela: 28, def: {}, var: {} }, store.get("mc_cfg", {}));
CFG.var ||= {};
const saveCot = () => { if (!store.set("mc_cotacoes", COT)) toast("Não consegui gravar neste navegador. Exporte a base para não perder."); };
const saveCfg = () => store.set("mc_cfg", CFG);

// ---------- mercado ----------
let MERC = null;
const SERIES = {}; // ref -> {fonte, ultima, t:[], v:[]}

function prepararSeries() {
  for (const k of Object.keys(STATS)) delete STATS[k];
  for (const [id, ref] of Object.entries(MERC.referencias)) {
    const todas = ref.series || {};
    // escolha do usuário > padrão da configuração > a mais recente
    let k = [CFG.var[id], ref.padrao].find((x) => x && todas[x]);
    if (!k) k = Object.keys(todas).sort((a, b) => (todas[b].ultima > todas[a].ultima ? 1 : -1))[0];
    if (!k) { SERIES[id] = null; continue; }
    const s = todas[k];
    SERIES[id] = { chave: k, fonte: s.fonte || k.split(":")[0], rotulo: s.rotulo || k, unidade: s.unidade || ref.unidade || "", ultima: s.ultima, t: s.pontos.map((p) => ms(p[0])), v: s.pontos.map((p) => p[1]) };
  }
}
const defasagem = (ref) => CFG.def[ref] ?? MERC?.referencias?.[ref]?.defasagem_dias ?? 7;

// último valor com data <= alvo, desde que não mais velho que tolDias
function valorEm(ref, alvo, tolDias = 10) {
  const s = SERIES[ref]; if (!s) return null;
  let lo = 0, hi = s.t.length - 1, r = -1;
  while (lo <= hi) { const m = (lo + hi) >> 1; if (s.t[m] <= alvo) { r = m; lo = m + 1; } else hi = m - 1; }
  if (r < 0 || alvo - s.t[r] > tolDias * DIA) return null;
  return s.v[r];
}
function variacao(ref, t0, t1, lag = 0) {
  const a = valorEm(ref, t0 - lag * DIA), b = valorEm(ref, t1 - lag * DIA);
  return a && b ? b / a - 1 : null;
}

const STATS = {};
function estatisticas(ref) {
  if (STATS[ref]) return STATS[ref];
  const s = SERIES[ref];
  if (!s) return (STATS[ref] = null);
  const n = s.t.length, tU = s.t[n - 1], vU = s.v[n - 1];
  const v7 = variacao(ref, tU - 7 * DIA, tU), v28 = variacao(ref, tU - 28 * DIA, tU);
  // posição nas últimas 52 semanas
  const ano = []; for (let i = n - 1; i >= 0 && s.t[i] >= tU - 365 * DIA; i--) ano.push(s.v[i]);
  const mn = Math.min(...ano), mx = Math.max(...ano);
  const pos = mx > mn ? (vU - mn) / (mx - mn) : 0.5;
  // movimento anormal: variação semanal comparada às dos últimos 3 anos
  const vs = [];
  for (let i = n - 1; i >= 0 && s.t[i] >= tU - 3 * 365 * DIA; i -= 1) { const c = variacao(ref, s.t[i] - 7 * DIA, s.t[i]); if (c != null) vs.push(c); }
  const m = mean(vs), sd = vs.length > 20 ? Math.sqrt(mean(vs.map((x) => (x - m) ** 2))) : null;
  const z = v7 != null && sd ? (v7 - m) / sd : null;
  return (STATS[ref] = { tU, vU, v7, v28, mn, mx, pos, z, saz: sazonal(ref, ms(hojeISO()), 30), idx: indiceMensal(ref) });
}

// o que aconteceu nos próximos `dias` a partir desta data, nos anos anteriores
function sazonal(ref, base, dias, anos = 5) {
  const r = [];
  for (let y = 1; y <= anos; y++) {
    const d = new Date(base); d.setUTCFullYear(d.getUTCFullYear() - y);
    const c = variacao(ref, d.getTime(), d.getTime() + dias * DIA);
    if (c != null) r.push({ ano: d.getUTCFullYear(), c });
  }
  if (r.length < 3) return null;
  const med = median(r.map((x) => x.c));
  const mesmo = r.filter((x) => Math.sign(x.c) === Math.sign(med)).length;
  return { med, mesmo, n: r.length, anos: r };
}
// índice sazonal por mês (média dos últimos 5 anos completos, cada ano normalizado pela média do ano)
function indiceMensal(ref) {
  const s = SERIES[ref]; if (!s) return null;
  const ultAno = new Date(s.t[s.t.length - 1]).getUTCFullYear() - 1;
  const acc = Array.from({ length: 12 }, () => []);
  for (let y = ultAno - 4; y <= ultAno; y++) {
    const meses = Array.from({ length: 12 }, () => []);
    s.t.forEach((t, i) => { const d = new Date(t); if (d.getUTCFullYear() === y) meses[d.getUTCMonth()].push(s.v[i]); });
    const med = meses.map(mean);
    if (med.filter((x) => x != null).length < 10) continue;
    const anoM = mean(med);
    med.forEach((x, m) => x != null && acc[m].push(x / anoM - 1));
  }
  const idx = acc.map(mean);
  return idx.filter((x) => x != null).length >= 10 ? idx : null;
}

// ---------- análise de uma cotação ----------
function anterior(row) {
  let best = null;
  for (const r of COT) {
    if (r.bandeira !== row.bandeira || r.produto !== row.produto || !r.venceu || !(r.fechado > 0) || r.data >= row.data) continue;
    if (!best || r.data > best.data) best = r;
  }
  return best;
}
function analisar(row) {
  const p = PROD[row.produto]; if (!p) return { status: "sem" };
  const ref = p.ref, lag = defasagem(ref), t1 = ms(row.data);
  const prev = anterior(row);
  const t0 = prev ? ms(prev.data) : t1 - CFG.janela * DIA;
  const mercado = SERIES[ref] ? variacao(ref, t0, t1, lag) : null;
  const custo = row.custo > 0 ? row.custo : null;
  const repasse = custo && row.pedido > 0 ? row.pedido / custo - 1 : null;
  const fechRep = custo && row.fechado > 0 ? row.fechado / custo - 1 : null;
  const gap = repasse != null && mercado != null ? repasse - mercado : null;
  const tol = CFG.tol / 100;
  const status = !custo && row.pedido > 0 ? "semcusto" : gap == null ? "sem" : gap > tol ? "acima" : gap < -tol ? "abaixo" : "alinhado";
  const teto = custo && mercado != null ? custo * (1 + mercado) : null;
  const ganho = row.pedido > 0 && row.fechado > 0 ? row.pedido - row.fechado : null;
  return { ref, lag, d0: iso(t0), prev, mercado, repasse, fechRep, gap, status, teto, ganho, ganhoPct: ganho != null ? ganho / row.pedido : null };
}
const ST = {
  acima: ["bad", "Acima do mercado"], alinhado: ["neu", "Alinhado"], abaixo: ["ok", "Abaixo do mercado"],
  sem: ["warn", "Sem referência"], semcusto: ["warn", "Informe o custo atual"],
};
const pill = (st) => `<span class="pill ${ST[st][0]}">${ST[st][1]}</span>`;

// ---------- gráficos SVG ----------
function niceTicks(a, b, n = 4) {
  const span = b - a || 1, step0 = span / n, mag = 10 ** Math.floor(Math.log10(step0));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= step0);
  const out = []; for (let v = Math.ceil(a / step) * step; v <= b + 1e-9; v += step) out.push(v);
  return out;
}
const CORES = ["var(--acc)", "var(--bad)", "var(--warn)", "var(--mut)"];
function lineChart(box, series, opt = {}) {
  box.innerHTML = '<svg role="img"></svg><div class="tip"></div>';
  const svg = box.firstChild, tip = box.lastChild;
  const all = series.flatMap((s) => s.pts);
  if (!all.length) { box.innerHTML = '<div class="empty">Sem dados para o período.</div>'; return; }
  svg.setAttribute("aria-label", opt.label || "Gráfico");
  const draw = () => {
    const W = box.clientWidth, H = box.clientHeight, small = W < 520;
    const L = small ? 44 : 58, R = 12, T = 12, B = 26;
    const x0 = Math.min(...all.map((p) => p[0])), x1 = Math.max(...all.map((p) => p[0]));
    let y0 = Math.min(...all.map((p) => p[1])), y1 = Math.max(...all.map((p) => p[1]));
    const padY = (y1 - y0) * 0.08 || y1 * 0.05 || 1; y0 -= padY; y1 += padY;
    const X = (t) => L + ((t - x0) / (x1 - x0 || 1)) * (W - L - R), Y = (v) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
    let g = "";
    for (const v of niceTicks(y0, y1, small ? 3 : 4)) g += `<line x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}" stroke="var(--rule)"/><text x="${L - 6}" y="${Y(v) + 4}" text-anchor="end" font-size="11" fill="var(--mut)">${esc(opt.fmtY ? opt.fmtY(v) : num(v, v < 20 ? 2 : 0))}</text>`;
    const span = (x1 - x0) / DIA, nT = small ? 3 : 6;
    for (let i = 0; i <= nT; i++) {
      const t = x0 + ((x1 - x0) * i) / nT, d = new Date(t);
      const lab = span > 900 ? d.getUTCFullYear() : String(d.getUTCMonth() + 1).padStart(2, "0") + "/" + String(d.getUTCFullYear()).slice(2);
      g += `<text x="${X(t)}" y="${H - 6}" text-anchor="${i === 0 ? "start" : i === nT ? "end" : "middle"}" font-size="11" fill="var(--mut)">${lab}</text>`;
    }
    series.forEach((s, k) => {
      if (!s.pts.length) return;
      const cor = s.cor || CORES[k];
      if (s.pontos) g += s.pts.map((p) => `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="4" fill="${cor}"/>`).join("");
      else g += `<path d="${s.pts.map((p, i) => (i ? "L" : "M") + X(p[0]).toFixed(1) + " " + Y(p[1]).toFixed(1)).join("")}" fill="none" stroke="${cor}" stroke-width="${k ? 1.6 : 2}" ${s.tracejado ? 'stroke-dasharray="5 4"' : ""}/>`;
    });
    g += `<line id="hv" y1="${T}" y2="${H - B}" stroke="var(--ink)" stroke-width="1" opacity="0"/>`;
    svg.innerHTML = g;
    svg.onpointermove = (e) => {
      const r = svg.getBoundingClientRect(), xm = e.clientX - r.left;
      const t = x0 + ((xm - L) / (W - L - R)) * (x1 - x0);
      const linhas = series.map((s) => {
        if (!s.pts.length) return "";
        let best = s.pts[0]; for (const p of s.pts) if (Math.abs(p[0] - t) < Math.abs(best[0] - t)) best = p;
        return `${esc(s.nome)}: ${esc(opt.fmtY ? opt.fmtY(best[1]) : num(best[1]))} (${br(iso(best[0]))})`;
      }).filter(Boolean);
      const hv = svg.querySelector("#hv"); hv.setAttribute("x1", xm); hv.setAttribute("x2", xm); hv.setAttribute("opacity", 0.3);
      tip.innerHTML = linhas.join("<br>"); tip.style.display = "block";
      tip.style.left = Math.min(xm + 12, W - tip.offsetWidth - 4) + "px"; tip.style.top = "8px";
    };
    svg.onpointerleave = () => { tip.style.display = "none"; svg.querySelector("#hv")?.setAttribute("opacity", 0); };
  };
  if (box._ro) box._ro.disconnect();
  box._ro = new ResizeObserver(draw); box._ro.observe(box);
}
function spark(ref) {
  const s = SERIES[ref]; if (!s) return "";
  const tU = s.t[s.t.length - 1], pts = [];
  for (let i = 0; i < s.t.length; i++) if (s.t[i] >= tU - 182 * DIA) pts.push([s.t[i], s.v[i]]);
  if (pts.length < 2) return "";
  const mn = Math.min(...pts.map((p) => p[1])), mx = Math.max(...pts.map((p) => p[1])), W = 200, H = 40;
  const d = pts.map((p, i) => (i ? "L" : "M") + (((p[0] - pts[0][0]) / (tU - pts[0][0])) * W).toFixed(1) + " " + (H - 3 - ((p[1] - mn) / (mx - mn || 1)) * (H - 6)).toFixed(1)).join("");
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true"><path d="${d}" fill="none" stroke="var(--acc)" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>`;
}


// ---------- variações semanais ----------
const SEM_CACHE = {};
function semanal(ref) {
  const s = SERIES[ref]; if (!s) return [];
  if (SEM_CACHE[ref]?.chave === s.chave) return SEM_CACHE[ref].w;
  const acc = new Map();
  s.t.forEach((t, i) => { const d = new Date(t).getUTCDay(), w = t - ((d + 6) % 7) * DIA; const a = acc.get(w) || [0, 0]; a[0] += s.v[i]; a[1]++; acc.set(w, a); });
  const w = [...acc.entries()].sort((a, b) => a[0] - b[0]).map(([t, [soma, n]]) => ({ t, v: soma / n, n }));
  SEM_CACHE[ref] = { chave: s.chave, w };
  return w;
}
function resumoSemanal(ref) {
  const w = semanal(ref); if (w.length < 2) return null;
  const idx = new Map(w.map((x) => [x.t, x.v])), u = w[w.length - 1];
  const em = (t) => idx.get(t) ?? idx.get(t - 7 * DIA) ?? idx.get(t + 7 * DIA) ?? null;
  const v4 = em(u.t - 28 * DIA), v52 = em(u.t - 364 * DIA);
  const ult = w.slice(-9).map((x, i, a) => (i ? x.v / a[i - 1].v - 1 : null)).slice(1);
  return { semana: u.t, media: u.v, n: u.n, vSem: u.v / w[w.length - 2].v - 1, v4: v4 ? u.v / v4 - 1 : null, v52: v52 ? u.v / v52 - 1 : null, ult, semanas: w.slice(-8).map((x) => x.t) };
}
const corVar = (v) => {
  if (v == null || !isFinite(v)) return "";
  const a = Math.min(Math.abs(v) / 0.15, 1) * 0.5 + 0.08;
  return `background:color-mix(in srgb, ${v > 0 ? "var(--bad)" : "var(--acc)"} ${Math.round(a * 100)}%, transparent)`;
};
const dm = (t) => { const d = new Date(t); return String(d.getUTCDate()).padStart(2, "0") + "/" + String(d.getUTCMonth() + 1).padStart(2, "0"); };
function renderSemanal() {
  const refs = CATS.flatMap((c) => Object.keys(MERC.referencias).filter((r) => MERC.referencias[r].categoria === c));
  const linhas = refs.map((r) => ({ r, x: resumoSemanal(r) })).filter((l) => l.x);
  if (!linhas.length) { $("#m-sem").innerHTML = ""; return; }
  // cabeçalho das 8 últimas semanas: usa a referência mais recente
  const base = linhas.reduce((a, b) => (b.x.semana > a.x.semana ? b : a)).x;
  const cols = base.semanas;
  const varNa = (r, t) => { const w = semanal(r), i = w.findIndex((x) => x.t === t); return i > 0 ? w[i].v / w[i - 1].v - 1 : null; };
  $("#m-sem").innerHTML = `
    <div class="lead" style="margin:32px 0 10px"><div><h2>Variação semanal</h2>
    <p>Média dos preços de cada semana (segunda a sexta) e a variação sobre a semana anterior. Vermelho = alta, petróleo = queda. Clique numa linha para ver a curva.</p></div>
    <button class="btn" id="m-sem-exp">Exportar histórico semanal</button></div>
    <div class="scroll"><table id="m-sem-tab"><thead><tr><th>Referência</th><th class="n">Semana de</th><th class="n">Média</th><th class="n">Semana</th><th class="n">4 sem.</th><th class="n">12 meses</th>
    ${cols.map((t) => `<th class="n">${dm(t)}</th>`).join("")}</tr></thead><tbody>
    ${linhas.map(({ r, x }) => `<tr class="click" data-ref="${esc(r)}" tabindex="0"><td><b>${esc(MERC.referencias[r].nome)}</b><br><span class="note" style="font-size:12px">${esc(SERIES[r].rotulo)} · ${esc(unidRef(r))}</span></td>
      <td class="n ${x.semana < base.semana ? "up" : ""}">${dm(x.semana)}</td><td class="n">${num(x.media, x.media < 20 ? 2 : 1)}</td>
      <td class="n ${cls(x.vSem)}"><b>${pct(x.vSem)}</b></td><td class="n ${cls(x.v4)}">${pct(x.v4)}</td><td class="n ${cls(x.v52)}">${pct(x.v52)}</td>
      ${cols.map((t) => { const v = varNa(r, t); return `<td class="n" style="${corVar(v)}">${pct(v)}</td>`; }).join("")}</tr>`).join("")}
    </tbody></table></div>
    <p class="note">“Semana de” em vermelho = referência sem dado na semana mais recente (fonte atrasada). As colunas com datas mostram a variação da semana iniciada naquela segunda-feira.</p>`;
  $$("#m-sem-tab tr.click").forEach((tr) => { tr.onclick = tr.onkeydown = (e) => { if (e.type === "keydown" && e.key !== "Enter") return; refSel = tr.dataset.ref; comparar = ""; renderMercado(); $("#m-detail").scrollIntoView({ behavior: "smooth", block: "start" }); }; });
  $("#m-sem-exp").onclick = () => {
    const out = [["Referência", "Série", "Unidade", "Semana (segunda)", "Média", "Boletins", "Var. semana %"]];
    for (const r of refs) { const w = semanal(r); w.forEach((x, i) => out.push([MERC.referencias[r].nome, SERIES[r].rotulo, unidRef(r), iso(x.t), +x.v.toFixed(4), x.n, i ? +((x.v / w[i - 1].v - 1) * 100).toFixed(2) : ""])); }
    baixar(`variacoes_semanais_${hojeISO()}`, out, "Semanas");
  };
}

// ---------- tela: Mercado ----------
let refSel = null, faixa = "1a", comparar = "";
const nomeRef = (r) => MERC.referencias[r]?.nome || r;
const unidRef = (r) => SERIES[r]?.unidade || MERC.referencias[r]?.unidade || "";

function renderMercado() {
  const refs = Object.keys(MERC.referencias);
  const alertas = [];
  const hoje = ms(hojeISO());
  const velhos = refs.filter((r) => !SERIES[r] || hoje - ms(SERIES[r].ultima) > 10 * DIA);
  if (velhos.length) {
    const ult = refs.map((r) => SERIES[r]?.ultima).filter(Boolean).sort().pop();
    alertas.push(["bad", `Dados de mercado desatualizados em ${velhos.length} de ${refs.length} referências`, `Último dado disponível: ${br(ult)}${velhos.some((r) => !SERIES[r]) ? ". Sem série: " + velhos.filter((r) => !SERIES[r]).map(nomeRef).join(", ") : ""}. A comparação das cotações recentes fica sem referência até o robô de coleta rodar (veja Ajustes e dados).`]);
  }
  for (const r of refs) {
    const st = estatisticas(r); if (!st) continue;
    if (st.saz && Math.abs(st.saz.med) >= 0.03 && st.saz.mesmo >= Math.max(3, st.saz.n - 1)) {
      const sobe = st.saz.med > 0;
      alertas.push([sobe ? "warn" : "ok", `${nomeRef(r)}: historicamente ${sobe ? "sobe" : "cai"} nos próximos 30 dias`,
        `Nos últimos ${st.saz.n} anos, ${sobe ? "subiu" : "caiu"} em ${st.saz.mesmo} deles a partir desta data (mediana ${pct(st.saz.med)}). ${sobe ? "Prepare-se para pedidos de repasse e avalie antecipar volume." : "Cobre redução dos fornecedores nas próximas rodadas."}`]);
    }
    if (st.z != null && Math.abs(st.z) >= 2 && hoje - st.tU <= 10 * DIA) {
      alertas.push([st.v7 > 0 ? "bad" : "ok", `${nomeRef(r)}: movimento fora do normal na última semana`, `Variação de ${pct(st.v7)} em 7 dias, ${num(Math.abs(st.z), 1)} desvios acima da variação semanal típica dos últimos 3 anos.`]);
    }
  }
  $("#m-alerts").innerHTML = alertas.length ? alertas.map(([c, t, d]) => `<li><span class="pill ${c}">${c === "bad" ? "Atenção" : c === "warn" ? "Sazonal" : "A favor"}</span><div><b>${esc(t)}</b><br><span class="note">${esc(d)}</span></div></li>`).join("") : `<li><span class="pill ok">OK</span><div>Nenhum alerta de mercado hoje.</div></li>`;

  if (!refSel) refSel = refs.find((r) => SERIES[r]) || refs[0];
  $("#m-cards").innerHTML = CATS.flatMap((c) => refs.filter((r) => MERC.referencias[r].categoria === c)).map((r) => {
    const st = estatisticas(r), ref = MERC.referencias[r];
    if (!st) return `<button class="card" data-ref="${esc(r)}" aria-pressed="${r === refSel}"><div class="t"><span>${esc(ref.nome)}</span><span>${esc(ref.categoria)}</span></div><div class="v">–</div><div class="note">Sem dados ainda. Aguardando a primeira coleta.</div></button>`;
    return `<button class="card" data-ref="${esc(r)}" aria-pressed="${r === refSel}">
      <div class="t"><span>${esc(ref.nome)}</span><span>${br(iso(st.tU))}</span></div>
      <div class="v">${num(st.vU, st.vU < 20 ? 2 : 1)}<small>${esc(unidRef(r))}</small></div>
      <div class="note" style="font-size:12.5px">${esc(SERIES[r].rotulo)}</div>
      <div class="vars"><span class="${cls(st.v7)}">1 sem ${pct(st.v7)}</span><span class="${cls(st.v28)}">4 sem ${pct(st.v28)}</span></div>
      ${spark(r)}
      <div class="meter" title="Posição entre a mínima e a máxima de 52 semanas"><i style="left:calc(${(st.pos * 100).toFixed(0)}% - 1px)"></i></div>
      <div class="ml"><span>mín 52s ${num(st.mn)}</span><span>máx ${num(st.mx)}</span></div>
    </button>`;
  }).join("");
  $$("#m-cards .card").forEach((b) => b.onclick = () => { refSel = b.dataset.ref; comparar = ""; renderMercado(); $("#m-detail").scrollIntoView({ behavior: "smooth", block: "start" }); });
  renderSemanal();
  renderDetalhe();
}

function renderDetalhe() {
  const r = refSel, ref = MERC.referencias[r], s = SERIES[r], st = estatisticas(r), el = $("#m-detail");
  if (!s) { el.innerHTML = `<h3>${esc(ref.nome)}</h3><p class="note">Sem série carregada.</p>`; return; }
  const prods = PRODUTOS.filter((p) => p.ref === r);
  const meses = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const mAtual = new Date().getMonth();
  const idx = st.idx, maxA = idx ? Math.max(...idx.map((x) => Math.abs(x || 0)), 0.01) : 1;
  el.innerHTML = `
    <div class="lead" style="margin:0"><div><h2>${esc(ref.nome)} <span class="note" style="font-family:Inter">${esc(unidRef(r))}</span></h2>
    <p>${esc(ref.descricao)} · fonte ${esc(MERC.fontes?.[s.fonte] || s.fonte)} · defasagem considerada ${defasagem(r)} dias</p>
    ${Object.keys(ref.series).length > 1 ? `<label class="f" style="margin-top:8px">Variedade / classe usada como referência<select id="d-var">${Object.entries(ref.series).map(([k, x]) => `<option value="${esc(k)}" ${k === s.chave ? "selected" : ""}>${esc(x.rotulo)} · até ${br(x.ultima)}</option>`).join("")}</select></label>` : ""}</div>
    <div class="seg" id="d-faixa">${["3m", "1a", "3a", "5a", "tudo"].map((f) => `<button aria-pressed="${f === faixa}" data-f="${f}">${f === "tudo" ? "Tudo" : f}</button>`).join("")}</div></div>
    <div class="grid">
      <div>
        <div class="toolbar" style="margin:12px 0 4px">
          <label class="f">Comparar com minhas cotações<select id="d-comp"><option value="">Não comparar</option>${prods.map((p) => `<option value="${p.id}" ${p.id === comparar ? "selected" : ""}>${esc(p.nome)} (custo fechado)</option>`).join("")}</select></label>
        </div>
        <div class="fig" id="d-fig"></div>
        <p class="note" id="d-leg"></p>
      </div>
      <div>
        <h3>Sazonalidade</h3>
        <p class="note">Quanto cada mês fica acima ou abaixo da média do ano (últimos 5 anos completos).</p>
        ${idx ? `<div class="bars">${idx.map((x, m) => {
          const w = Math.abs(x || 0) / maxA * 50;
          return `<div class="b ${m === mAtual ? "cur" : ""}"><span>${meses[m]}</span><div class="track"><span style="${x >= 0 ? `left:50%;width:${w}%;background:var(--bad)` : `right:50%;width:${w}%;background:var(--acc)`}"></span></div><span style="text-align:right">${pct(x)}</span></div>`;
        }).join("")}</div>` : `<p class="note">Histórico curto demais para calcular.</p>`}
        <div class="box" style="margin-top:16px">${st.saz ? `<b>Próximos 30 dias, pelo histórico:</b> mediana ${pct(st.saz.med)}; ${st.saz.med >= 0 ? "subiu" : "caiu"} em ${st.saz.mesmo} de ${st.saz.n} anos.<br><span class="note">${st.saz.anos.map((a) => `${a.ano}: ${pct(a.c)}`).join(" · ")}</span>` : "Histórico insuficiente para projeção sazonal."}</div>
      </div>
    </div>`;
  $$("#d-faixa button").forEach((b) => b.onclick = () => { faixa = b.dataset.f; renderDetalhe(); });
  $("#d-comp").onchange = (e) => { comparar = e.target.value; renderDetalhe(); };
  const dv = $("#d-var");
  if (dv) dv.onchange = () => { CFG.var[r] = dv.value; saveCfg(); prepararSeries(); renderTudo(); };
  const dias = { "3m": 92, "1a": 366, "3a": 1096, "5a": 1827, tudo: 1e6 }[faixa];
  const tU = s.t[s.t.length - 1], ini = tU - dias * DIA;
  let pts = []; for (let i = 0; i < s.t.length; i++) if (s.t[i] >= ini) pts.push([s.t[i], s.v[i]]);
  if (pts.length > 1500) { const k = Math.ceil(pts.length / 1500); pts = pts.filter((_, i) => i % k === 0 || i === pts.length - 1); }
  if (!comparar) {
    lineChart($("#d-fig"), [{ nome: s.rotulo, pts }], { label: `Preço de ${ref.nome}`, fmtY: (v) => num(v, v < 20 ? 2 : 0) });
    $("#d-leg").textContent = `Preço em ${unidRef(r)} (${s.rotulo}). Passe o cursor para ver os valores.`;
  } else {
    const lag = defasagem(r) * DIA;
    const cots = COT.filter((c) => c.produto === comparar && c.venceu && c.fechado > 0).sort((a, b) => (a.data < b.data ? -1 : 1));
    const t0 = cots.length ? Math.min(ms(cots[0].data) - 60 * DIA, ini) : ini;
    const refPts = []; for (let i = 0; i < s.t.length; i++) if (s.t[i] + lag >= t0) refPts.push([s.t[i] + lag, s.v[i]]);
    const b0 = refPts[0]?.[1];
    const porData = {}; cots.forEach((c) => { (porData[c.data] ||= []).push(c.fechado); });
    const cPts = Object.entries(porData).map(([d, v]) => [ms(d), mean(v)]);
    const refNoPrimeiro = cPts.length ? valorEm(r, cPts[0][0] - lag) : null;
    const cb = cPts[0]?.[1];
    const fator = refNoPrimeiro && b0 ? refNoPrimeiro / b0 : 1;
    lineChart($("#d-fig"), [
      { nome: `${ref.nome} (deslocado ${defasagem(r)}d)`, pts: refPts.map((p) => [p[0], (p[1] / b0) * 100]) },
      { nome: `${PROD[comparar].nome} fechado`, pts: cPts.map((p) => [p[0], (p[1] / cb) * 100 * fator]), pontos: true, cor: "var(--bad)" },
    ], { label: "Índice base 100", fmtY: (v) => num(v, 0) });
    $("#d-leg").textContent = cPts.length
      ? `Índice base 100. A referência está deslocada ${defasagem(r)} dias para a frente, para coincidir com quando chega ao seu custo. Pontos = média do custo fechado de ${PROD[comparar].nome} em todas as bandeiras. Pontos acima da linha = custo subiu mais que o mercado.`
      : `Ainda não há cotações fechadas de ${PROD[comparar].nome} para comparar.`;
  }
}

// ---------- tela: Rodada ----------
let RASC = [];
const ultimoFechado = (band, prod, data) => anterior({ bandeira: band, produto: prod, data });

function montarRascunho() {
  const data = $("#r-data").value, band = $("#r-band").value;
  const exist = COT.filter((c) => c.data === data && c.bandeira === band);
  if (exist.length) RASC = exist.map((c) => ({ ...c }));
  else RASC = PRODUTOS.map((p) => {
    const u = ultimoFechado(band, p.id, data);
    return { id: crypto.randomUUID?.() || String(Math.random()), data, bandeira: band, produto: p.id, fornecedor: u?.fornecedor || FORNECEDORES[p.cat][0], custo: u?.fechado ?? null, pedido: null, fechado: null, venceu: true, obs: "" };
  });
  RASC.sort((a, b) => PRODUTOS.indexOf(PROD[a.produto]) - PRODUTOS.indexOf(PROD[b.produto]));
  renderRodada();
}
function calcCells(r) {
  const a = analisar(r);
  return {
    merc: `<span class="${cls(a.mercado)}">${pct(a.mercado)}</span>`,
    rep: `<span class="${cls(a.repasse)}">${pct(a.repasse)}</span>`,
    teto: a.teto != null ? "R$ " + num(a.teto) : "–",
    st: r.pedido > 0 ? pill(a.status) : "",
  };
}
function renderRodada() {
  $("#r-tol").textContent = num(CFG.tol, 1) + " p.p.";
  const cat = $("#r-cat").value;
  const fmtIn = (v) => (v == null ? "" : N2.format(v));
  let html = `<thead><tr><th>Produto</th><th>Fornecedor</th><th class="n">Custo atual R$/kg</th><th class="n">Pedido R$/kg</th><th class="n">Repasse pedido</th><th class="n">Mercado no período</th><th class="n">Teto justificado</th><th class="n">Fechado R$/kg</th><th>Venceu</th><th>Status</th><th></th></tr></thead><tbody>`;
  let catAtual = "";
  RASC.forEach((r, i) => {
    const p = PROD[r.produto]; if (cat && p.cat !== cat) return;
    if (p.cat !== catAtual) { catAtual = p.cat; html += `<tr class="grp"><td colspan="11">${esc(catAtual)} · referência ${esc(nomeRef(p.ref))}</td></tr>`; }
    const c = calcCells(r), forn = FORNECEDORES[p.cat].includes(r.fornecedor) ? FORNECEDORES[p.cat] : [r.fornecedor, ...FORNECEDORES[p.cat]];
    html += `<tr data-i="${i}">
      <td>${esc(p.nome)}</td>
      <td><select data-c="fornecedor" aria-label="Fornecedor">${forn.map((f) => `<option ${f === r.fornecedor ? "selected" : ""}>${esc(f)}</option>`).join("")}<option value="__outro">Outro…</option></select></td>
      <td class="n"><input type="text" inputmode="decimal" data-c="custo" value="${esc(fmtIn(r.custo))}" aria-label="Custo atual"></td>
      <td class="n"><input type="text" inputmode="decimal" data-c="pedido" value="${esc(fmtIn(r.pedido))}" aria-label="Preço pedido"></td>
      <td class="n" data-o="rep">${c.rep}</td><td class="n" data-o="merc">${c.merc}</td><td class="n" data-o="teto">${c.teto}</td>
      <td class="n"><input type="text" inputmode="decimal" data-c="fechado" value="${esc(fmtIn(r.fechado))}" aria-label="Preço fechado"></td>
      <td><input type="checkbox" data-c="venceu" ${r.venceu ? "checked" : ""} aria-label="Fornecedor vencedor" style="width:22px;height:22px"></td>
      <td data-o="st">${c.st}</td>
      <td><button class="btn sm" data-add="${i}" title="Registrar outro fornecedor para este item">+ fornecedor</button></td></tr>`;
  });
  $("#r-tab").innerHTML = html + "</tbody>";
}
function atualizarLinha(tr) {
  const r = RASC[+tr.dataset.i], c = calcCells(r);
  for (const k of ["rep", "merc", "teto", "st"]) tr.querySelector(`[data-o="${k}"]`).innerHTML = c[k];
}
function ligarRodada() {
  const tab = $("#r-tab");
  tab.addEventListener("input", (e) => {
    const tr = e.target.closest("tr[data-i]"); if (!tr) return;
    const r = RASC[+tr.dataset.i], k = e.target.dataset.c;
    if (k === "venceu") r.venceu = e.target.checked;
    else if (k === "fornecedor") return;
    else r[k] = parseNum(e.target.value);
    atualizarLinha(tr);
  });
  tab.addEventListener("change", (e) => {
    if (e.target.dataset.c !== "fornecedor") return;
    const tr = e.target.closest("tr[data-i]"), r = RASC[+tr.dataset.i];
    if (e.target.value === "__outro") {
      const box = document.createElement("input"); box.type = "text"; box.placeholder = "Nome do fornecedor"; box.style.maxWidth = "150px";
      e.target.replaceWith(box); box.focus();
      box.onchange = () => { r.fornecedor = box.value.trim() || r.fornecedor; renderRodada(); };
    } else r.fornecedor = e.target.value;
  });
  tab.addEventListener("click", (e) => {
    const b = e.target.closest("[data-add]"); if (!b) return;
    const base = RASC[+b.dataset.add], p = PROD[base.produto];
    const usados = RASC.filter((x) => x.produto === base.produto).map((x) => x.fornecedor);
    RASC.splice(+b.dataset.add + 1, 0, { ...base, id: crypto.randomUUID?.() || String(Math.random()), fornecedor: FORNECEDORES[p.cat].find((f) => !usados.includes(f)) || "Genérico", pedido: null, fechado: null, venceu: false });
    renderRodada();
  });
  // colar coluna do Excel: preenche para baixo
  tab.addEventListener("paste", (e) => {
    const inp = e.target; if (!["custo", "pedido", "fechado"].includes(inp.dataset?.c)) return;
    const txt = (e.clipboardData || window.clipboardData).getData("text");
    const linhas = txt.split(/\r?\n/).filter((l) => l.trim() !== "");
    if (linhas.length < 2) return;
    e.preventDefault();
    const k = inp.dataset.c, trs = $$("tr[data-i]", tab), ini = trs.indexOf(inp.closest("tr"));
    linhas.forEach((l, j) => { const tr = trs[ini + j]; if (!tr) return; RASC[+tr.dataset.i][k] = parseNum(l.split("\t")[0]); });
    renderRodada(); toast(`${Math.min(linhas.length, trs.length - ini)} valores colados em “${k}”.`);
  });
  $("#r-data").onchange = $("#r-band").onchange = montarRascunho;
  $("#r-cat").onchange = renderRodada;
  $("#r-limpar").onclick = () => { RASC.forEach((r) => { r.pedido = null; r.fechado = null; }); renderRodada(); };
  $("#r-salvar").onclick = () => {
    const data = $("#r-data").value, band = $("#r-band").value;
    const validas = RASC.filter((r) => r.pedido > 0 || r.fechado > 0).map((r) => ({ ...r, data, bandeira: band }));
    if (!validas.length) { toast("Preencha ao menos um preço pedido."); return; }
    const semCusto = validas.filter((r) => !(r.custo > 0)).length;
    COT = COT.filter((c) => !(c.data === data && c.bandeira === band)).concat(validas);
    saveCot();
    toast(`Rodada salva: ${validas.length} linhas de ${band} em ${br(data)}.${semCusto ? ` ${semCusto} sem custo atual (sem cálculo de repasse).` : ""} Exporte a base para guardar no SharePoint.`);
    renderNegociacao();
  };
}

// ---------- tela: Negociação ----------
let selArg = null;
function filtrarNeg() {
  const d = $("#n-data").value, b = $("#n-band").value, c = $("#n-cat").value, st = $("#n-st").value;
  return COT.filter((r) => (!d || r.data === d) && (!b || r.bandeira === b) && (!c || PROD[r.produto]?.cat === c))
    .map((r) => ({ r, a: analisar(r) })).filter((x) => !st || x.a.status === st)
    .sort((x, y) => (y.r.data > x.r.data ? 1 : y.r.data < x.r.data ? -1 : (y.a.gap ?? -9) - (x.a.gap ?? -9)));
}
function renderNegociacao() {
  const datas = [...new Set(COT.map((c) => c.data))].sort().reverse();
  const selD = $("#n-data"), atual = selD.value;
  selD.innerHTML = `<option value="">Todas</option>` + datas.map((d) => `<option value="${d}">${br(d)}</option>`).join("");
  selD.value = datas.includes(atual) ? atual : datas[0] || "";
  const linhas = filtrarNeg();
  if (!COT.length) {
    $("#n-kpis").innerHTML = ""; $("#n-tab").innerHTML = "";
    $("#n-arg").innerHTML = `<div class="empty">Nenhuma cotação ainda. Lance uma rodada em “Rodada de cotação”, importe um Excel em “Ajustes e dados” ou carregue o exemplo.</div>`;
    return;
  }
  const acima = linhas.filter((x) => x.a.status === "acima");
  const ganhos = linhas.filter((x) => x.r.venceu && x.a.ganhoPct != null);
  $("#n-kpis").innerHTML = `
    <div class="kpi"><div class="k">Itens cotados</div><div class="x">${linhas.length}</div><div class="d">${new Set(linhas.map((x) => x.r.produto)).size} produtos</div></div>
    <div class="kpi"><div class="k">Pedidos acima do mercado</div><div class="x up">${acima.length}</div><div class="d">tolerância ${num(CFG.tol, 1)} p.p.</div></div>
    <div class="kpi"><div class="k">Repasse pedido médio</div><div class="x">${pct(mean(linhas.map((x) => x.a.repasse)))}</div><div class="d">mercado no período ${pct(mean(linhas.map((x) => x.a.mercado)))}</div></div>
    <div class="kpi"><div class="k">Redução obtida sobre o pedido</div><div class="x down">${num((mean(ganhos.map((x) => x.a.ganhoPct)) ?? 0) * 100, 1)}%</div><div class="d">${ganhos.length} negociações fechadas</div></div>`;
  $("#n-tab").innerHTML = `<thead><tr><th>Data</th><th>Bandeira</th><th>Produto</th><th>Fornecedor</th><th class="n">Custo atual</th><th class="n">Pedido</th><th class="n">Repasse</th><th class="n">Mercado</th><th class="n">Diferença</th><th class="n">Teto</th><th class="n">Fechado</th><th class="n">Ganho R$/kg</th><th>Status</th></tr></thead><tbody>` +
    linhas.map(({ r, a }) => `<tr class="click" data-id="${esc(r.id)}" tabindex="0">
      <td>${br(r.data)}</td><td>${esc(r.bandeira)}</td><td>${esc(PROD[r.produto]?.nome || r.produto)}</td><td>${esc(r.fornecedor)}${r.venceu ? "" : ' <span class="note">(perdeu)</span>'}</td>
      <td class="n">${num(r.custo)}</td><td class="n">${num(r.pedido)}</td><td class="n ${cls(a.repasse)}">${pct(a.repasse)}</td><td class="n ${cls(a.mercado)}">${pct(a.mercado)}</td>
      <td class="n ${a.gap > CFG.tol / 100 ? "up" : ""}">${pp(a.gap)}</td><td class="n">${num(a.teto)}</td><td class="n">${num(r.fechado)}</td><td class="n">${num(a.ganho)}</td><td>${pill(a.status)}</td></tr>`).join("") + "</tbody>";
  $$("#n-tab tr.click").forEach((tr) => { tr.onclick = tr.onkeydown = (e) => { if (e.type === "keydown" && e.key !== "Enter") return; selArg = tr.dataset.id; renderArgumento(); }; });
  renderArgumento();
}
function textoArgumento(r, a) {
  const p = PROD[r.produto], ref = MERC.referencias[a.ref], s = SERIES[a.ref];
  if (a.mercado == null) return [`Sem referência de mercado para ${p.nome} entre ${br(a.d0)} e ${br(r.data)} (defasagem ${a.lag} dias). Verifique se o robô de coleta está em dia.`];
  const fonte = s.rotulo;
  const t = [
    `${r.fornecedor} pediu ${pct(a.repasse)} em ${p.nome} (de R$ ${num(r.custo)} para R$ ${num(r.pedido)}/kg).`,
    `No mesmo período, ${a.prev ? "desde a última negociação em " + br(a.prev.data) : "nos últimos " + CFG.janela + " dias"}, a referência ${ref.nome} (${fonte}, praça SP) variou ${pct(a.mercado)}, já considerando ${a.lag} dias de defasagem até o custo.`,
  ];
  if (a.status === "acima") t.push(`O pedido está ${pp(a.gap)} acima do que o mercado justifica. O teto coerente com o mercado é R$ ${num(a.teto)}/kg${a.mercado < 0 ? ", abaixo do custo atual: há espaço para pedir redução" : ""}.`);
  else if (a.status === "abaixo") t.push(`O pedido está abaixo da variação do mercado (${pp(a.gap)}). Condição favorável; vale travar volume neste preço.`);
  else t.push(`O pedido está alinhado ao mercado (diferença de ${pp(a.gap)}). Teto de referência: R$ ${num(a.teto)}/kg.`);
  if (r.fechado > 0) t.push(`Fechado a R$ ${num(r.fechado)}/kg: ${pct(a.fechRep)} sobre o custo anterior, ${num(a.ganho)} R$/kg abaixo do pedido (redução de ${num(a.ganhoPct * 100, 1)}%).`);
  return t;
}
function renderArgumento() {
  const box = $("#n-arg"), it = COT.find((c) => c.id === selArg);
  if (!it) { box.innerHTML = `<p class="note">Clique numa linha da tabela para gerar o argumento de negociação.</p>`; return; }
  const t = textoArgumento(it, analisar(it));
  box.innerHTML = `<div class="arg"><h3 style="margin-bottom:8px">Argumento · ${esc(PROD[it.produto].nome)} · ${esc(it.fornecedor)}</h3>${t.map((x) => `<p>${esc(x)}</p>`).join("")}<button class="btn sm" id="n-copy">Copiar texto</button></div>`;
  $("#n-copy").onclick = async () => { try { await navigator.clipboard.writeText(t.join("\n")); toast("Argumento copiado."); } catch { toast("Não consegui copiar; selecione o texto e copie."); } };
}

// ---------- tela: Relatório ----------
function linhasRelatorio() {
  const de = $("#rel-de").value, ate = $("#rel-ate").value, b = $("#rel-band").value;
  return COT.filter((r) => r.venceu && r.fechado > 0 && r.pedido > 0 && r.custo > 0 && (!de || r.data.slice(0, 7) >= de) && (!ate || r.data.slice(0, 7) <= ate) && (!b || r.bandeira === b))
    .map((r) => ({ r, a: analisar(r) }));
}
function renderRelatorio() {
  const L = linhasRelatorio(), body = $("#rel-body");
  const de = $("#rel-de").value, ate = $("#rel-ate").value;
  const per = de && ate ? (de === ate ? mesNome(de) : `${mesNome(de)} a ${mesNome(ate)}`) : "todo o período";
  if (!L.length) { body.innerHTML = `<div class="empty">Nenhuma negociação fechada (com custo, pedido e fechado) em ${esc(per)}.</div>`; return; }
  const rp = mean(L.map((x) => x.a.repasse)), mk = mean(L.map((x) => x.a.mercado)), fc = mean(L.map((x) => x.a.fechRep)), gn = mean(L.map((x) => x.a.ganhoPct));
  const tol = CFG.tol / 100, acimaF = L.filter((x) => x.a.mercado != null && x.a.fechRep - x.a.mercado > tol);
  const porProd = PRODUTOS.map((p) => { const g = L.filter((x) => x.r.produto === p.id); return g.length ? { p, n: g.length, rp: mean(g.map((x) => x.a.repasse)), mk: mean(g.map((x) => x.a.mercado)), fc: mean(g.map((x) => x.a.fechRep)), gk: mean(g.map((x) => x.a.ganho)), gp: mean(g.map((x) => x.a.ganhoPct)) } : null; }).filter(Boolean);
  const maxV = Math.max(0.01, ...porProd.flatMap((x) => [x.rp, x.mk, x.fc].map((v) => Math.abs(v || 0))));
  const bar = (v, cor) => `<div class="track" style="height:8px;margin:2px 0"><span style="${(v || 0) >= 0 ? `left:50%;width:${(Math.abs(v || 0) / maxV) * 50}%` : `right:50%;width:${(Math.abs(v) / maxV) * 50}%`};background:${cor}"></span></div>`;
  body.innerHTML = `
    <h3 style="font-size:22px;margin-bottom:14px">Em ${esc(per)}, os fornecedores pediram ${pct(rp)} em média, o mercado justificava ${pct(mk)} e fechamos em ${pct(fc)}.</h3>
    <div class="kpis">
      <div class="kpi"><div class="k">Negociações fechadas</div><div class="x">${L.length}</div><div class="d">${new Set(L.map((x) => x.r.bandeira)).size} bandeiras · ${porProd.length} produtos</div></div>
      <div class="kpi"><div class="k">Repasse pedido médio</div><div class="x up">${pct(rp)}</div><div class="d">sobre o custo anterior</div></div>
      <div class="kpi"><div class="k">Mercado no período</div><div class="x">${pct(mk)}</div><div class="d">CEPEA/CEAGESP com defasagem</div></div>
      <div class="kpi"><div class="k">Repasse fechado médio</div><div class="x">${pct(fc)}</div><div class="d">${acimaF.length} fechamentos acima do mercado</div></div>
      <div class="kpi"><div class="k">Redução sobre o pedido</div><div class="x down">${num(gn * 100, 1)}%</div><div class="d">ganho de custo negociado</div></div>
    </div>
    <div class="scroll"><table class="stack"><thead><tr><th>Produto</th><th class="n">Negociações</th><th class="n">Pedido</th><th class="n">Mercado</th><th class="n">Fechado</th><th style="min-width:160px">Pedido · mercado · fechado</th><th class="n">Ganho R$/kg</th><th class="n">Ganho %</th></tr></thead><tbody>
    ${porProd.map((x) => `<tr><td>${esc(x.p.nome)}</td><td class="n">${x.n}</td><td class="n">${pct(x.rp)}</td><td class="n">${pct(x.mk)}</td><td class="n">${pct(x.fc)}</td><td><div class="bars">${bar(x.rp, "var(--bad)")}${bar(x.mk, "var(--mut)")}${bar(x.fc, "var(--acc)")}</div></td><td class="n">${num(x.gk)}</td><td class="n down">${num(x.gp * 100, 1)}%</td></tr>`).join("")}
    </tbody></table></div>
    <p class="note">Barras: vermelho = repasse pedido, cinza = mercado, petróleo = fechado. Ganho = pedido − fechado. O ganho em R$ totais (com volume comprado) entra na versão 2.</p>
    ${acimaF.length ? `<div class="box"><b>Fechamentos acima do mercado (revisar na próxima rodada):</b> ${acimaF.map((x) => `${esc(PROD[x.r.produto].nome)} / ${esc(x.r.fornecedor)} / ${esc(x.r.bandeira)} (${pp(x.a.fechRep - x.a.mercado)})`).join("; ")}</div>` : ""}`;
}
function periodoRel() {
  const m = COT.map((c) => c.data.slice(0, 7)).sort();
  if (m.length) { $("#rel-de").value = m[0]; $("#rel-ate").value = m[m.length - 1]; }
}
const mesNome = (ym) => { const [y, m] = ym.split("-"); return ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][+m - 1] + "/" + y; };

// ---------- Excel / CSV ----------
const COLS = ["Data", "Bandeira", "Categoria", "Produto", "Fornecedor", "Custo_Atual", "Preco_Pedido", "Preco_Fechado", "Venceu", "Obs"];
const paraLinha = (r) => [r.data, r.bandeira, PROD[r.produto]?.cat || "", PROD[r.produto]?.nome || r.produto, r.fornecedor, r.custo, r.pedido, r.fechado, r.venceu ? "S" : "N", r.obs || ""];
function baixar(nome, linhas, aba = "Dados") {
  try {
    if (window.XLSX) {
      const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(linhas), aba);
      XLSX.writeFile(wb, nome + ".xlsx");
    } else {
      const csv = "﻿" + linhas.map((l) => l.map((v) => { const s = v == null ? "" : typeof v === "number" ? String(v).replace(".", ",") : String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(";")).join("\r\n");
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); a.download = nome + ".csv"; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    }
  } catch (e) { toast("Este ambiente bloqueou o download. Use o app publicado no GitHub Pages."); }
}
const ALIAS = { data: ["data", "data cotacao", "data compra", "data negociacao"], bandeira: ["bandeira", "loja", "uf cencosud"], produto: ["produto", "item", "produto item negociado"], fornecedor: ["fornecedor"],
  custo: ["custo atual", "custo", "custo atual sistema", "custo sistema"], pedido: ["preco pedido", "pedido", "cotacao", "cotacao cencosud", "custo pago cencosud"], fechado: ["preco fechado", "fechado", "preco final"], venceu: ["venceu", "vencedor"], obs: ["obs", "observacao"] };
function dataDe(v) {
  if (v == null || v === "") return null;
  if (typeof v === "number") return iso(Date.UTC(1899, 11, 30) + v * DIA);
  const s = String(v).trim(); let m;
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return `${m[1]}-${m[2]}-${m[3]}`;
  if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})/))) return `${m[3].length === 2 ? "20" + m[3] : m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}
function produtoDe(v) {
  const n = norm(v); return PRODUTOS.find((p) => norm(p.nome) === n || p.id === v)?.id || PRODUTOS.find((p) => n.includes(norm(p.nome)))?.id || null;
}
function importarLinhas(matriz) {
  const cab = matriz[0].map(norm), idx = {};
  for (const [k, al] of Object.entries(ALIAS)) idx[k] = cab.findIndex((c) => al.includes(c));
  if (idx.data < 0 || idx.produto < 0) throw new Error("planilha sem colunas Data e Produto");
  let ok = 0, ign = 0;
  for (const l of matriz.slice(1)) {
    const g = (k) => (idx[k] >= 0 ? l[idx[k]] : null);
    const data = dataDe(g("data")), produto = produtoDe(g("produto"));
    if (!data || !produto) { if (l.some((x) => x !== "" && x != null)) ign++; continue; }
    const v = norm(g("venceu"));
    const row = { id: crypto.randomUUID?.() || String(Math.random()), data, produto, bandeira: String(g("bandeira") ?? "").trim() || "Sem bandeira", fornecedor: String(g("fornecedor") ?? "").trim() || "Genérico",
      custo: parseNum(g("custo")), pedido: parseNum(g("pedido")), fechado: parseNum(g("fechado")), venceu: idx.venceu < 0 ? true : ["s", "sim", "x", "1", "true", "verdadeiro"].includes(v), obs: String(g("obs") ?? "") };
    const k = (r) => [r.data, r.bandeira, r.produto, norm(r.fornecedor)].join("|");
    COT = COT.filter((c) => k(c) !== k(row)); COT.push(row); ok++;
  }
  return { ok, ign };
}
async function importarArquivos(files) {
  let tot = 0, ign = 0, erros = [];
  for (const f of files) {
    try {
      let mat;
      if (/\.csv$/i.test(f.name)) {
        const txt = await f.text(), sep = (txt.split("\n")[0].match(/;/g) || []).length >= (txt.split("\n")[0].match(/,/g) || []).length ? ";" : ",";
        mat = txt.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim()).map((l) => l.split(sep).map((x) => x.replace(/^"|"$/g, "")));
      } else {
        if (!window.XLSX) throw new Error("leitor de Excel não carregou (sem internet?). Salve como CSV.");
        const wb = XLSX.read(await f.arrayBuffer(), { type: "array" });
        // usa a primeira aba que tenha as colunas Data e Produto (o modelo tem uma aba "Como usar")
        const abas = wb.SheetNames.map((n) => XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: "" }));
        mat = abas.find((m) => m.length && m[0].map(norm).some((c) => ALIAS.data.includes(c)) && m[0].map(norm).some((c) => ALIAS.produto.includes(c))) || abas[0];
      }
      const r = importarLinhas(mat); tot += r.ok; ign += r.ign;
    } catch (e) { erros.push(`${f.name}: ${e.message}`); }
  }
  saveCot(); periodoRel(); renderTudo();
  toast(`${tot} cotações importadas${ign ? `, ${ign} linhas ignoradas (sem data ou produto reconhecido)` : ""}${erros.length ? ". Erros: " + erros.join("; ") : ""}.`);
}

// ---------- exemplo ----------
function carregarExemplo() {
  const ex = [], bases = { "file-de-peito": 17.9, sobrecoxa: 10.4, alcatra: 39.9, "contra-file": 44.9, "coxao-mole": 36.5, dianteiro: 22.0, "carre-suino": 19.9, banana: 4.2, batata: 3.6, cebola: 3.2, "maca-gala": 8.9, "ovos-20": 13.5, tomate: 4.1 };
  const spreads = [0.06, -0.01, 0.08, 0.03, 0.01, 0.05, 0.02, 0.09, -0.02, 0.04, 0.07, 0.0, 0.11];
  const d1 = "2026-07-10", d2 = "2026-08-07", r2 = (v) => Math.round(v * 100) / 100;
  for (const band of ["Bretas", "Prezunic"]) PRODUTOS.forEach((p, i) => {
    const f = FORNECEDORES[p.cat][0], forn = p.cat === "Bovino" ? "JBS" : f;
    const m1 = variacao(p.ref, ms(d1) - 28 * DIA, ms(d1), defasagem(p.ref)) ?? 0.02;
    const c1 = bases[p.id] * (band === "Prezunic" ? 1.03 : 1), f1 = r2(c1 * (1 + m1 + 0.01));
    ex.push({ id: `ex-${band}-${p.id}-1`, data: d1, bandeira: band, produto: p.id, fornecedor: forn, custo: r2(c1), pedido: r2(c1 * (1 + m1 + 0.035)), fechado: f1, venceu: true, obs: "EXEMPLO" });
    const m2 = variacao(p.ref, ms(d1), ms(d2), defasagem(p.ref)) ?? 0.01, sp = spreads[i] + (band === "Prezunic" ? 0.01 : 0);
    ex.push({ id: `ex-${band}-${p.id}-2`, data: d2, bandeira: band, produto: p.id, fornecedor: forn, custo: f1, pedido: r2(f1 * (1 + m2 + sp)), fechado: r2(f1 * (1 + m2 + Math.min(sp * 0.35, sp - 0.005))), venceu: true, obs: "EXEMPLO" });
    if (i % 4 === 0) ex.push({ id: `ex-${band}-${p.id}-3`, data: d2, bandeira: band, produto: p.id, fornecedor: FORNECEDORES[p.cat][1], custo: f1, pedido: r2(f1 * (1 + m2 + sp + 0.03)), fechado: null, venceu: false, obs: "EXEMPLO" });
  });
  COT = COT.filter((c) => c.obs !== "EXEMPLO").concat(ex); saveCot(); periodoRel(); renderTudo();
  toast("Exemplo carregado: rodadas de 10/07 e 07/08/2026 para Bretas e Prezunic (marcadas como EXEMPLO).");
}

// ---------- tela: Ajustes ----------
function renderAjustes() {
  $("#a-tol").value = CFG.tol; $("#a-jan").value = CFG.janela;
  $("#a-def").innerHTML = `<table><thead><tr><th>Referência</th><th>Fonte em uso</th><th class="n">Último dado</th><th class="n">Dias</th></tr></thead><tbody>${Object.entries(MERC.referencias).map(([id, r]) =>
    `<tr><td>${esc(r.nome)}</td><td class="note">${esc(SERIES[id] ? SERIES[id].rotulo : "sem dados")}</td><td class="n">${br(SERIES[id]?.ultima)}</td><td class="n"><input type="number" min="0" max="60" step="1" data-def="${esc(id)}" value="${defasagem(id)}" style="width:72px;min-height:38px" aria-label="Defasagem ${esc(r.nome)}"></td></tr>`).join("")}</tbody></table>`;
  $$("[data-def]").forEach((i) => i.onchange = () => { CFG.def[i.dataset.def] = Math.max(0, parseNum(i.value) ?? 0); saveCfg(); renderTudo(); });
  $("#a-qtd").textContent = `${COT.length} cotações neste navegador${COT.length ? `, de ${br(COT.map((c) => c.data).sort()[0])} a ${br(COT.map((c) => c.data).sort().pop())}` : ""}.`;
  const st = MERC.status || {};
  $("#a-status").innerHTML = `<p class="note">Última execução do robô: ${MERC.gerado_em ? new Date(MERC.gerado_em).toLocaleString("pt-BR") : "–"}</p>` +
    ["cepea", "ceagesp", "manual"].map((f) => `<p style="margin:4px 0">${pill2(st[f])} ${esc(MERC.fontes?.[f] || f)}</p>`).join("");
  $("#a-log").textContent = (MERC.log || []).join("\n") || "Sem registros.";
}
const pill2 = (s) => `<span class="pill ${s === "ok" ? "ok" : s === "parcial" ? "warn" : s === "erro" ? "bad" : "neu"}">${esc(s || "não executada")}</span>`;
function ligarAjustes() {
  $("#a-tol").onchange = (e) => { CFG.tol = Math.max(0, parseNum(e.target.value) ?? 2); saveCfg(); renderTudo(); };
  $("#a-jan").onchange = (e) => { CFG.janela = Math.max(7, parseNum(e.target.value) ?? 28); saveCfg(); renderTudo(); };
  $("#a-imp").onchange = (e) => { if (e.target.files.length) importarArquivos([...e.target.files]); e.target.value = ""; };
  $("#a-exp").onclick = () => baixar(`base_cotacoes_${hojeISO()}`, [COLS, ...COT.slice().sort((a, b) => (a.data < b.data ? -1 : 1)).map(paraLinha)], "Cotacoes");
  $("#a-mod").onclick = () => baixar("modelo_cotacoes", [COLS, ["2026-11-27", "Bretas", "Bovino", "Contra Filé", "JBS", 44.9, 47.5, 46.2, "S", ""], ["2026-11-27", "Bretas", "Bovino", "Contra Filé", "Minerva", 44.9, 48.9, "", "N", "perdeu"]], "Cotacoes");
  $("#a-ex").onclick = carregarExemplo;
  $("#a-clr").onclick = () => {
    const b = $("#a-clr");
    if (b.dataset.conf) { COT = []; saveCot(); delete b.dataset.conf; b.textContent = "Apagar base deste navegador"; renderTudo(); toast("Base local apagada."); }
    else { b.dataset.conf = 1; b.textContent = "Clique de novo para confirmar"; setTimeout(() => { delete b.dataset.conf; b.textContent = "Apagar base deste navegador"; }, 4000); }
  };
  $("#n-exp").onclick = () => baixar(`matriz_negociacao_${hojeISO()}`, [["Data", "Bandeira", "Produto", "Fornecedor", "Venceu", "Custo atual", "Pedido", "Repasse pedido %", "Referência", "Mercado no período %", "Diferença p.p.", "Teto R$/kg", "Fechado", "Ganho R$/kg", "Status"],
    ...filtrarNeg().map(({ r, a }) => [r.data, r.bandeira, PROD[r.produto]?.nome, r.fornecedor, r.venceu ? "S" : "N", r.custo, r.pedido, a.repasse != null ? +(a.repasse * 100).toFixed(2) : "", nomeRef(a.ref), a.mercado != null ? +(a.mercado * 100).toFixed(2) : "", a.gap != null ? +(a.gap * 100).toFixed(2) : "", a.teto != null ? +a.teto.toFixed(2) : "", r.fechado, a.ganho != null ? +a.ganho.toFixed(2) : "", ST[a.status][1]])], "Matriz");
  $("#rel-exp").onclick = () => baixar(`relatorio_ganho_${hojeISO()}`, [["Data", "Bandeira", "Produto", "Fornecedor", "Custo anterior", "Pedido", "Fechado", "Repasse pedido %", "Mercado %", "Repasse fechado %", "Ganho R$/kg", "Ganho %"],
    ...linhasRelatorio().map(({ r, a }) => [r.data, r.bandeira, PROD[r.produto]?.nome, r.fornecedor, r.custo, r.pedido, r.fechado, +(a.repasse * 100).toFixed(2), a.mercado != null ? +(a.mercado * 100).toFixed(2) : "", +(a.fechRep * 100).toFixed(2), +a.ganho.toFixed(2), +(a.ganhoPct * 100).toFixed(2)])], "Relatorio");
  $("#rel-print").onclick = () => { try { window.print(); } catch { toast("Impressão bloqueada aqui; use o app no GitHub Pages."); } };
  for (const id of ["#n-data", "#n-band", "#n-cat", "#n-st"]) $(id).onchange = () => { selArg = null; renderNegociacao(); };
  for (const id of ["#rel-de", "#rel-ate", "#rel-band"]) $(id).onchange = renderRelatorio;
}

// ---------- navegação ----------
const VIEWS = ["mercado", "rodada", "negociacao", "relatorio", "ajustes"];
function rota() {
  const v = VIEWS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "mercado";
  VIEWS.forEach((x) => ($("#v-" + x).hidden = x !== v));
  $$("nav a").forEach((a) => (a.getAttribute("href") === "#" + v ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  if (v === "rodada") renderRodada();
}
function renderTudo() {
  renderMercado(); renderNegociacao(); renderRelatorio(); renderAjustes();
  if (!$("#v-rodada").hidden) renderRodada();
}

async function iniciar() {
  try {
    const r = await fetch("data/mercado.json", { cache: "no-cache" });
    if (!r.ok) throw new Error("HTTP " + r.status);
    MERC = await r.json();
  } catch (e) {
    $("#fresh").className = "pill bad"; $("#fresh").textContent = "Não consegui ler data/mercado.json";
    $("#v-mercado").innerHTML = `<div class="empty">Arquivo de mercado não encontrado (${esc(e.message)}). Rode o robô de coleta no GitHub (aba Actions) ou abra o app pelo GitHub Pages.</div>`;
    return;
  }
  prepararSeries();
  const ult = Object.values(SERIES).filter(Boolean).map((s) => s.ultima).sort().pop();
  const dias = ult ? Math.round((ms(hojeISO()) - ms(ult)) / DIA) : null;
  const f = $("#fresh");
  f.className = "pill " + (dias == null ? "bad" : dias <= 5 ? "ok" : dias <= 10 ? "warn" : "bad");
  f.textContent = ult ? `Mercado até ${br(ult)}${dias > 5 ? ` · ${dias} dias sem atualizar` : ""}` : "Sem dados de mercado";

  const opts = (arr) => arr.map((x) => `<option>${esc(x)}</option>`).join("");
  $("#r-band").innerHTML = opts(BANDEIRAS);
  for (const id of ["#n-band", "#rel-band"]) $(id).innerHTML = `<option value="">Todas</option>` + opts(BANDEIRAS);
  for (const id of ["#r-cat", "#n-cat"]) $(id).insertAdjacentHTML("beforeend", opts(CATS));
  $("#r-data").value = hojeISO();
  const mes = hojeISO().slice(0, 7);
  const meses = COT.map((c) => c.data.slice(0, 7)).sort();
  $("#rel-de").value = meses[0] || mes; $("#rel-ate").value = meses.pop() || mes;
  ligarRodada(); ligarAjustes();
  montarRascunho();
  renderTudo();
  window.addEventListener("hashchange", rota); rota();
}
iniciar();
}
