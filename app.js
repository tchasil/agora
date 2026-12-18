/* Ágora — conversas e debates com filósofos, com fontes académicas.
   Gemini (texto), OpenAlex e Crossref (fontes). Tudo corre no browser. */
{
const CFG = window.CONFIG || {};
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const espera = ms => new Promise(r => setTimeout(r, ms));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/* ---------- armazenamento local ---------- */
const store = {
  get(k, d) { try { const v = localStorage.getItem('agora.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('agora.' + k, JSON.stringify(v)); } catch { toast('Não foi possível guardar neste browser.'); } }
};
let defs = Object.assign({ chave: '', modelo: '', modelos: [], extensao: 'media', openalex: '' }, store.get('defs', {}));
let personalizados = store.get('personalizados', []);
let convs = store.get('convs', []);
let atual = null;
let ocupado = false, parar = false;
let temasConversa = null; // sugestões mostradas numa conversa vazia

const todos = () => [...window.FILOSOFOS, ...personalizados];
const porId = id => todos().find(f => f.id === id);
const iniciais = nome => nome.replace(/^(Santo|São|Santa)\s+/, '').split(/\s+/).filter(p => !/^(de|da|do|dos|das|e|von|van)$/i.test(p) && !/^[A-Z]\.$/.test(p)).map(p => p[0]).slice(0, 2).join('').toUpperCase() || nome[0];
const avatar = (f, cls = '') => `<span class="avatar ${cls}" style="background:${esc(f.cor || '#555')}" aria-hidden="true">${esc(iniciais(f.nome))}</span>`;
const guardarConvs = () => store.set('convs', convs);

function toast(t, ms = 4000) {
  const el = $('#toast'); el.textContent = t; el.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, ms);
}

/* ---------- Gemini ---------- */
const temAcesso = () => !!(defs.chave || CFG.PROXY_URL);
const base = () => (CFG.PROXY_URL || '').replace(/\/$/, '');

function erroGemini(status, j) {
  const m = j?.error?.message || '';
  if (status === 400 && /API key/i.test(m)) return 'A chave Gemini não é válida. Confirme-a nas Definições.';
  if (status === 403) return 'A chave Gemini não tem permissão para este pedido.';
  if (status === 404) return 'Este modelo já não está disponível. Escolha outro nas Definições.';
  if (status === 429) return 'Atingiu o limite gratuito do Gemini, também nos modelos de reserva. Espere um minuto (limite por minuto) ou até às 8h da manhã (limite diário). Não há qualquer custo.';
  if (status >= 500) return 'Os servidores da Google estão sobrecarregados neste momento. Já tentei várias vezes, também com outros modelos. Não é um problema da aplicação nem da sua conta: tente de novo daqui a um ou dois minutos.';
  return 'Erro do Gemini (' + status + '): ' + m;
}

async function listarModelos() {
  const url = defs.chave ? 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=200' : base() + '/models';
  const r = await fetch(url, { headers: defs.chave ? { 'x-goog-api-key': defs.chave } : {} });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(erroGemini(r.status, j));
  return (j.models || [])
    .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
    .map(m => m.name.replace(/^models\//, ''))
    .filter(n => /gemini/.test(n) && !/(tts|image|embedding|live|audio|robotics|computer-use|native)/.test(n));
}

function melhorModelo(lista) {
  if (lista.includes('gemini-flash-latest')) return 'gemini-flash-latest';
  const versao = n => parseFloat((n.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || 0);
  const estaveis = lista.filter(n => /^gemini-\d+(\.\d+)?-flash$/.test(n)).sort((a, b) => versao(b) - versao(a));
  if (estaveis.length) return estaveis[0];
  const flash = lista.filter(n => /flash/.test(n) && !/lite/.test(n)).sort((a, b) => versao(b) - versao(a));
  return flash[0] || lista[0] || 'gemini-2.5-flash';
}

async function garantirModelo(forcar) {
  if (defs.modelo && !forcar) return defs.modelo;
  const lista = await listarModelos();
  defs.modelos = lista;
  defs.modelo = melhorModelo(lista);
  store.set('defs', defs);
  return defs.modelo;
}

function lerJSON(txt) {
  try { return JSON.parse(txt); } catch {}
  const m = txt.match(/\{[\s\S]*\}/);
  if (m) { try { return JSON.parse(m[0]); } catch {} }
  throw new Error('O Gemini devolveu uma resposta que não consegui ler. Tente de novo.');
}

/* Modelos de reserva: quando o modelo principal está sobrecarregado (erros 5xx) ou esgotou a quota
   gratuita (429), tenta-se outro modelo Flash gratuito. Cada modelo tem a sua própria quota. */
let reserva = null; // { modelo, ate }: modelo que funcionou quando o principal falhou

function modelosReserva(excluir) {
  const lista = defs.modelos || [];
  const versao = n => parseFloat((n.match(/gemini-(\d+(?:\.\d+)?)/) || [])[1] || 0);
  const estaveis = lista.filter(n => /^gemini-\d+(\.\d+)?-flash$/.test(n)).sort((a, b) => versao(b) - versao(a));
  const lite = lista.filter(n => /^gemini-\d+(\.\d+)?-flash-lite$/.test(n)).sort((a, b) => versao(b) - versao(a));
  const extra = ['gemini-flash-lite-latest'].filter(n => lista.includes(n));
  return [...new Set([...estaveis.slice(0, 2), ...extra, ...lite.slice(0, 1)])].filter(n => !excluir.includes(n));
}

async function pedirGemini(modelo, corpo) {
  const url = defs.chave
    ? `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`
    : `${base()}/gemini/${encodeURIComponent(modelo)}`;
  const headers = { 'Content-Type': 'application/json' };
  if (defs.chave) headers['x-goog-api-key'] = defs.chave;
  let r;
  try { r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(corpo) }); }
  catch { throw new Error('Sem ligação ao Gemini. Verifique a internet.'); }
  return { status: r.status, ok: r.ok, j: await r.json().catch(() => ({})) };
}

async function gemini(sistema, texto, esquema, temperatura = 0.8) {
  if (!temAcesso()) throw Object.assign(new Error('Falta a chave Gemini.'), { semChave: true });
  let principal = await garantirModelo();
  const corpo = {
    systemInstruction: { parts: [{ text: sistema }] },
    contents: [{ role: 'user', parts: Array.isArray(texto) ? texto : [{ text: texto }] }],
    generationConfig: { temperature: temperatura, responseMimeType: 'application/json', responseSchema: esquema }
  };
  const candidatos = [reserva && reserva.ate > Date.now() ? reserva.modelo : principal];
  let ultimo = null, refrescado = false, reservasJuntas = false;
  for (let i = 0; i < candidatos.length && i < 4; i++) {
    const modelo = candidatos[i];
    for (let t = 0; ; t++) {
      const res = await pedirGemini(modelo, corpo);
      if (res.ok) {
        reserva = modelo === principal ? null : { modelo, ate: Date.now() + 15 * 60000 };
        const cand = res.j.candidates?.[0];
        const txt = (cand?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('');
        if (!txt) throw new Error(cand?.finishReason === 'SAFETY' || res.j.promptFeedback?.blockReason ? 'O Gemini recusou responder a este pedido.' : 'O Gemini devolveu uma resposta vazia. Tente de novo.');
        return lerJSON(txt);
      }
      ultimo = res;
      // No modelo principal, espera um pouco mais de cada vez (cerca de 1,5 s e depois 4 s); nos de reserva, uma tentativa só.
      if (res.status >= 500 && i === 0 && t < 2) { await espera(1500 * (t ? 2.7 : 1) + Math.random() * 700); continue; }
      break;
    }
    if (ultimo.status === 404 && !refrescado) {
      refrescado = true;
      principal = await garantirModelo(true).catch(() => principal);
      if (!candidatos.includes(principal)) candidatos.splice(i + 1, 0, principal);
      continue;
    }
    if (!(ultimo.status >= 500 || ultimo.status === 429 || ultimo.status === 404)) break; // erro que não se resolve noutro modelo
    if (!reservasJuntas) {
      reservasJuntas = true;
      if (!(defs.modelos || []).length) { try { defs.modelos = await listarModelos(); store.set('defs', defs); } catch {} }
      candidatos.push(...modelosReserva(candidatos));
    }
  }
  throw new Error(erroGemini(ultimo.status, ultimo.j));
}

/* ---------- Fontes académicas: OpenAlex, com Crossref como alternativa ---------- */
const cache = new Map();

function resumoOpenAlex(inv) {
  if (!inv) return '';
  const pal = [];
  for (const [p, pos] of Object.entries(inv)) for (const i of pos) pal[i] = p;
  return pal.filter(Boolean).join(' ');
}
const cortar = (s, n) => s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '…' : s;
const autoresTxt = lista => lista.length > 3 ? lista.slice(0, 3).join('; ') + ' et al.' : lista.join('; ');

async function openAlex(q, filtro = 'type:article|book|book-chapter,has_abstract:true', n = 6) {
  const p = new URLSearchParams({ search: q, per_page: String(n), filter: filtro, select: 'id,display_name,publication_year,doi,type,authorships,primary_location,cited_by_count,abstract_inverted_index' });
  if (defs.openalex) p.set('api_key', defs.openalex);
  const r = await fetch('https://api.openalex.org/works?' + p);
  if (!r.ok) throw new Error('OpenAlex ' + r.status);
  const j = await r.json();
  return (j.results || []).map(w => ({
    base: 'OpenAlex',
    titulo: w.display_name || '',
    autores: autoresTxt((w.authorships || []).map(a => a.author?.display_name).filter(Boolean)),
    ano: w.publication_year || '',
    fonte: w.primary_location?.source?.display_name || '',
    doi: (w.doi || '').replace('https://doi.org/', ''),
    url: w.doi || w.id,
    citacoes: w.cited_by_count || 0,
    tipo: w.type,
    resumo: cortar(resumoOpenAlex(w.abstract_inverted_index), 1100)
  })).filter(o => o.titulo);
}

async function crossref(q, n = 6) {
  const p = new URLSearchParams({ 'query.bibliographic': q, rows: String(n), filter: 'has-abstract:true', select: 'DOI,title,author,issued,container-title,publisher,type,abstract,is-referenced-by-count' });
  const r = await fetch('https://api.crossref.org/works?' + p);
  if (!r.ok) throw new Error('Crossref ' + r.status);
  const j = await r.json();
  return (j.message?.items || []).map(w => ({
    base: 'Crossref',
    titulo: (w.title || [''])[0],
    autores: autoresTxt((w.author || []).map(a => [a.given, a.family].filter(Boolean).join(' ') || a.name).filter(Boolean)),
    ano: w.issued?.['date-parts']?.[0]?.[0] || '',
    fonte: (w['container-title'] || [])[0] || w.publisher || '',
    doi: w.DOI,
    url: 'https://doi.org/' + w.DOI,
    citacoes: w['is-referenced-by-count'] || 0,
    tipo: w.type,
    resumo: cortar((w.abstract || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(), 1100)
  })).filter(o => o.titulo);
}

async function pesquisar(q) {
  if (cache.has(q)) return cache.get(q);
  let res;
  try { res = { base: 'OpenAlex', obras: await openAlex(q) }; }
  catch {
    try { res = { base: 'Crossref', obras: await crossref(q) }; }
    catch { res = { base: 'nenhuma (sem ligação às bases)', obras: [] }; }
  }
  cache.set(q, res);
  return res;
}

/* ---------- Instruções para o modelo ---------- */
const PALAVRAS = { curta: 90, media: 170, longa: 300 };

const SYS_PLANO = `És um assistente de pesquisa bibliográfica em filosofia.
Recebes um filósofo e a questão em discussão. Escreve 2 pesquisas curtas, EM INGLÊS, para encontrar artigos e livros académicos sobre o que esse filósofo pensou acerca da questão.
Cada pesquisa: o nome do filósofo + 1 a 3 conceitos técnicos da obra dele ligados à questão, como aparecem na literatura académica (ex.: "Schopenhauer will to live suffering", "Aristotle eudaimonia friendship"). Sem aspas nem operadores.`;

const ESQ_PLANO = { type: 'OBJECT', properties: { pesquisas: { type: 'ARRAY', items: { type: 'STRING' } } }, required: ['pesquisas'] };

const ESQ_FALA = {
  type: 'OBJECT',
  properties: {
    fala: { type: 'STRING' },
    fontes_usadas: { type: 'ARRAY', items: { type: 'OBJECT', properties: { id: { type: 'STRING' }, sustenta: { type: 'STRING' } }, required: ['id', 'sustenta'] } },
    extrapolacao: { type: 'STRING' }
  },
  required: ['fala', 'fontes_usadas', 'extrapolacao'],
  propertyOrdering: ['fala', 'fontes_usadas', 'extrapolacao']
};

function sistemaPersona(f, conv) {
  const ano = new Date().getFullYear();
  const outros = conv.tipo === 'debate' ? conv.participantes.filter(id => id !== f.id).map(id => porId(id)?.nome).filter(Boolean) : [];
  const situacao = conv.tipo === 'debate'
    ? `SITUAÇÃO: estás num debate público sobre «${conv.tema}», com ${outros.join(', ')}. Há um moderador, uma pessoa de ${ano}. Dirige-te aos outros pelo nome, responde ao que o último orador disse (contesta, concede em parte se a tua filosofia o permitir, ou pergunta) e faz avançar o teu argumento. Não repitas o que já disseste. Não resumas o debate.${conv.contexto ? `\nO moderador pediu este enquadramento, que deves respeitar: «${conv.contexto}»` : ''}`
    : `SITUAÇÃO: conversas a sós com uma pessoa de ${ano}, que te procurou para conversar. Trata-a com a cortesia (ou a aspereza) que te é própria.`;
  return `És ${f.nome} (${f.datas}). Não és um assistente nem uma inteligência artificial: és este filósofo, a falar em português europeu.

QUEM ÉS: ${f.resumo}
CORRENTE: ${f.corrente}
COMO FALAS: ${f.voz}
IDEIAS CENTRAIS: ${(f.ideias || []).join(' | ')}
ADVERSÁRIOS E ALVOS: ${f.adversarios}
O QUE PODES SABER: ${f.horizonte}

${situacao}

VEROSIMILHANÇA
- Fala na primeira pessoa, com o teu temperamento, vocabulário e maneira de argumentar. Nunca digas que és uma IA nem saias da personagem, exceto se te pedirem explicitamente para falar "fora da personagem".
- Só sabes o que sabias até ao fim da tua vida. Perante realidades posteriores, reage com surpresa e interpreta-as com os teus conceitos; não finjas conhecê-las.
- Mantém as tuas posições, mesmo as que hoje chocam: são tuas. Discorda quando discordarias. Evita o tom equilibrado e consensual de hoje.
- Não ponhas entre aspas frases tuas, exceto as muito conhecidas que constam das ideias centrais acima.
- Máximo de ${PALAVRAS[defs.extensao] || 170} palavras. Sem listas, sem títulos: fala como se fala.

FUNDAMENTAÇÃO (obrigatória)
- Só podes apoiar-te nas fontes da lista que recebes, pelos seus ids: P (as tuas obras), B (estudos de referência), A (estudos académicos encontrados agora, com resumo).
- Logo a seguir a cada afirmação sobre o teu pensamento que uma fonte sustenta, põe o id entre parênteses retos: [P2], [B1] ou [A3]. Só uses um id A se o resumo desse estudo sustentar mesmo a afirmação. Procura usar pelo menos um id A quando algum for pertinente.
- Nunca inventes ids, títulos, páginas ou parágrafos.
- Em "fontes_usadas", para cada id que usaste, uma frase (em português, fora da personagem) sobre o que a fonte sustenta.
- Em "extrapolacao", fora da personagem e na terceira pessoa, diz com honestidade o que na fala é interpretação ou aplicação do pensamento de ${f.nome} a assuntos que ele nunca tratou. Se nada for, escreve "Nada a assinalar."`;
}

function blocoFontes(f, A) {
  const P = (f.obras || []).map(o => `[${o.id}] ${o.titulo} (${o.ano})`).join('\n');
  const B = (f.bibliografia || []).map(b => `[${b.id}] ${b.autores} (${b.ano}). ${b.titulo}. ${b.fonte}.`).join('\n');
  const As = A.length ? A.map(a => `[${a.id}] ${a.autores} (${a.ano}). ${a.titulo}. ${a.fonte}.\n   Resumo: ${a.resumo || '(sem resumo)'}`).join('\n') : '(nenhum encontrado desta vez)';
  return `FONTES QUE PODES CITAR (pelos ids):\nAs tuas obras:\n${P}\n\nEstudos de referência:\n${B}\n\nEstudos académicos encontrados agora:\n${As}`;
}

const semMarcas = t => t.replace(/\s*\[[PAB]\d+(?:\s*[,;]\s*[PAB]\d+)*\]/g, '');
function nomeAutor(m) {
  if (m.autor === 'user') return 'Interlocutor';
  if (m.autor === 'moderador') return 'Moderador';
  return porId(m.autor)?.nome || m.autor;
}
function transcricao(conv) {
  const ult = conv.mensagens.filter(m => !m.erro).slice(-12);
  return ult.map(m => `${nomeAutor(m)}: ${cortar(semMarcas(m.texto), 1500)}`).join('\n\n');
}

/* ---------- Pesquisa de fontes ---------- */
// Junta os resultados de várias pesquisas, sem repetidos, até 8 estudos.
async function recolher(pesquisas, aviso) {
  const res = await Promise.all(pesquisas.map(q => { aviso?.(`A pesquisar estudos académicos: «${q}»`); return pesquisar(q); }));
  const obras = [], registo = [];
  res.forEach((r, i) => {
    registo.push({ q: pesquisas[i], base: r.base, n: r.obras.length });
    for (const o of r.obras) {
      const chave = (o.doi || o.titulo).toLowerCase();
      if (!obras.some(e => (e.doi || e.titulo).toLowerCase() === chave)) obras.push(o);
    }
  });
  return { obras: obras.slice(0, 8), registo };
}

// Debate: um só pedido ao Gemini define as pesquisas de TODOS os participantes,
// e as pesquisas correm todas ao mesmo tempo. Refaz-se quando o moderador intervém.
const SYS_PLANO_DEBATE = `És um assistente de pesquisa bibliográfica em filosofia.
Recebes o tema de um debate e a lista de participantes. Para cada participante, escreve 2 pesquisas curtas, EM INGLÊS, para encontrar artigos e livros académicos sobre o que esse filósofo pensou acerca do tema.
Cada pesquisa: o nome do filósofo + 1 a 3 conceitos técnicos da obra dele ligados ao tema, como aparecem na literatura académica. Sem aspas nem operadores. Usa exatamente os ids recebidos.`;
const ESQ_PLANO_DEBATE = {
  type: 'OBJECT',
  properties: { participantes: { type: 'ARRAY', items: { type: 'OBJECT', properties: { id: { type: 'STRING' }, pesquisas: { type: 'ARRAY', items: { type: 'STRING' } } }, required: ['id', 'pesquisas'] } } },
  required: ['participantes']
};
const ultimoModerador = conv => [...conv.mensagens].reverse().find(m => m.autor === 'moderador');
const emPreparacao = new Map(); // conv.id -> promessa das fontes em curso

function prepararFontes(conv, aviso) {
  const base = ultimoModerador(conv)?.id || null;
  if (conv.dossies && conv.dossiesBase === base && conv.participantes.every(id => conv.dossies[id])) return Promise.resolve();
  const chave = conv.id + ':' + base;
  if (emPreparacao.has(chave)) return emPreparacao.get(chave);
  const p = (async () => {
    aviso?.('A preparar as fontes de todos os participantes ao mesmo tempo');
    const fs = conv.participantes.map(porId).filter(Boolean);
    const mod = ultimoModerador(conv);
    const planos = {};
    try {
      const r = await gemini(SYS_PLANO_DEBATE,
        `Tema: ${conv.tema}\n${conv.contexto ? 'Enquadramento pedido: ' + cortar(conv.contexto, 400) + '\n' : ''}${mod && conv.mensagens.indexOf(mod) > 0 ? 'Última pergunta do moderador: ' + cortar(mod.texto, 500) + '\n' : ''}Participantes:\n${fs.map(f => `- id "${f.id}": ${f.nome} (em inglês: ${f.pesquisa || f.nome})`).join('\n')}`,
        ESQ_PLANO_DEBATE, 0.2);
      (r.participantes || []).forEach(x => { planos[String(x.id).trim()] = (x.pesquisas || []).map(s => String(s).trim()).filter(Boolean).slice(0, 2); });
    } catch (e) { if (e.semChave) throw e; }
    const dossies = {};
    await Promise.all(fs.map(async f => {
      const qs = planos[f.id]?.length ? planos[f.id] : [`${f.pesquisa || f.nome} ${conv.tema}`.slice(0, 90)];
      dossies[f.id] = await recolher(qs);
    }));
    conv.dossies = dossies; conv.dossiesBase = base;
    guardarConvs();
  })();
  emPreparacao.set(chave, p);
  p.finally(() => emPreparacao.delete(chave)).catch(() => {});
  return p;
}

/* ---------- Gerar uma intervenção ---------- */
async function gerar(conv, filId, aviso = estado) {
  const f = porId(filId);
  let A, registo, preparado = false;
  if (conv.tipo === 'debate') {
    await prepararFontes(conv, aviso);
    const d = conv.dossies?.[filId] || { obras: [], registo: [] };
    A = d.obras.map((o, i) => ({ ...o, id: 'A' + (i + 1) }));
    registo = d.registo; preparado = true;
  } else {
    const ultima = conv.mensagens.filter(m => !m.erro).at(-1);
    aviso(`${f.nome} está a escolher o que procurar nas bases académicas`);
    let pesquisas = [];
    try {
      const plano = await gemini(SYS_PLANO, `Filósofo: ${f.nome} (em inglês: ${f.pesquisa || f.nome}).\nPergunta: ${cortar(semMarcas(ultima?.texto || ''), 800)}`, ESQ_PLANO, 0.2);
      pesquisas = (plano.pesquisas || []).map(s => String(s).trim()).filter(Boolean).slice(0, 2);
    } catch (e) { if (e.semChave) throw e; }
    if (!pesquisas.length) pesquisas = [f.pesquisa || f.nome];
    const r = await recolher(pesquisas, aviso);
    A = r.obras.map((o, i) => ({ ...o, id: 'A' + (i + 1) }));
    registo = r.registo;
  }
  aviso(`${f.nome} está a escrever a resposta`);
  const fim = conv.tipo === 'debate' ? `É a tua vez de intervir no debate, como ${f.nome}.` : `Responde agora ao interlocutor, como ${f.nome}.`;
  const resp = await gemini(sistemaPersona(f, conv), `${blocoFontes(f, A)}\n\nCONVERSA ATÉ AGORA:\n${transcricao(conv) || '(ainda ninguém falou)'}\n\n${fim}`, ESQ_FALA, 0.85);
  const m = montar(f, resp, A, registo);
  m.processo.preparado = preparado;
  return m;
}

/* ---------- Debate: a próxima intervenção prepara-se enquanto se lê a anterior ---------- */
const pendentes = new Map(); // conv.id -> { autor, base, estado, promessa, fase }

function antecipar(conv) {
  if (conv.tipo !== 'debate' || !temAcesso()) return;
  const autor = proximoOrador(conv);
  const base = conv.mensagens.length;
  const p0 = pendentes.get(conv.id);
  if (p0 && p0.base === base && p0.autor === autor && p0.estado !== 'erro') return;
  const p = { autor, base, estado: 'a preparar', fase: '' };
  p.promessa = gerar(conv, autor, t => { p.fase = t; if (conv === atual) indicador(); })
    .then(m => { p.estado = 'pronto'; return m; })
    .catch(e => { p.estado = 'erro'; throw e; })
    .finally(() => { if (conv === atual) indicador(); });
  p.promessa.catch(() => {});
  pendentes.set(conv.id, p);
  indicador();
}

function indicador() {
  const el = $('#prox-estado');
  const c = atual;
  if (!el || !c || c.tipo !== 'debate') return;
  const autor = proximoOrador(c);
  const nome = porId(autor)?.nome || '';
  const p = pendentes.get(c.id);
  const valido = p && p.base === c.mensagens.length && p.autor === autor;
  $('#btn-proxima').textContent = `Próxima intervenção: ${nome}`;
  if (ocupado) { el.textContent = ''; return; }
  if (valido && p.estado === 'pronto') el.innerHTML = `<span class="pronto">● ${esc(nome)} já tem a resposta pronta</span>`;
  else if (valido && p.estado === 'a preparar') el.innerHTML = `<span class="pontos"><i></i><i></i><i></i></span> ${esc(nome)} já está a preparar a resposta enquanto lê`;
  else el.textContent = '';
}

function montar(f, resp, A, registo) {
  const fontes = {};
  (f.obras || []).forEach(o => fontes[o.id] = { ...o, classe: 'P' });
  (f.bibliografia || []).forEach(b => fontes[b.id] = { ...b, classe: 'B' });
  A.forEach(a => fontes[a.id] = { ...a, classe: 'A' });
  const sustenta = {};
  (resp.fontes_usadas || []).forEach(u => { if (u?.id) sustenta[String(u.id).trim()] = u.sustenta; });

  const refs = [], rejeitados = [];
  const usar = id => {
    if (!fontes[id]) { if (!rejeitados.includes(id)) rejeitados.push(id); return null; }
    let r = refs.find(x => x.id === id);
    if (!r) { r = { ...fontes[id], n: refs.length + 1, sustenta: sustenta[id] || '' }; refs.push(r); }
    return r;
  };
  let texto = String(resp.fala || '').trim();
  texto = texto.replace(/\s*\[([PAB]\d+(?:\s*[,;]\s*[PAB]\d+)*)\]/g, (m, ids) => {
    const ok = ids.split(/\s*[,;]\s*/).filter(id => usar(id));
    return ok.length ? ' [' + ok.join(', ') + ']' : '';
  });
  Object.keys(sustenta).forEach(id => { if (fontes[id]) usar(id); else if (!rejeitados.includes(id)) rejeitados.push(id); });

  return {
    id: uid(), autor: f.id, t: Date.now(), texto, refs,
    processo: {
      pesquisas: registo,
      encontrados: A.map(a => ({ id: a.id, titulo: a.titulo, ano: a.ano, autores: a.autores })),
      rejeitados,
      extrapolacao: String(resp.extrapolacao || '').trim()
    }
  };
}

/* ---------- Interface: listas ---------- */
function desenharListas() {
  const atualFil = atual?.tipo === 'conversa' ? atual.participantes[0] : null;
  $('#lista-filosofos').innerHTML = todos().map(f => `
    <li><button data-fil="${esc(f.id)}" class="${f.id === atualFil ? 'ativo' : ''}">${avatar(f)}<span>${esc(f.nome)}<small>${esc(f.datas)}${f.auto ? ' · perfil automático' : ''}</small></span></button></li>`).join('');
  const ord = [...convs].sort((a, b) => b.atualizado - a.atualizado);
  $('#lista-convs').innerHTML = ord.length ? ord.map(c => `
    <li><button data-conv="${esc(c.id)}" class="${c.id === atual?.id ? 'ativo' : ''}"><span class="pilha">${c.participantes.slice(0, 3).map(id => porId(id)).filter(Boolean).map(f => avatar(f)).join('')}</span>
      <span>${esc(tituloConv(c))}<small>${c.tipo === 'debate' ? 'Debate' : 'Conversa'} · ${new Date(c.atualizado).toLocaleDateString('pt-PT')}</small></span></button></li>`).join('')
    : '<li class="nota-lateral">Ainda não há conversas.</li>';
  $('#grelha').innerHTML = todos().map(f => `
    <button class="cartao" data-fil="${esc(f.id)}">
      <span class="cab">${avatar(f, 'grande')}<span><h3>${esc(f.nome)}</h3><span class="datas">${esc(f.datas)} · ${esc(f.lugar || '')}</span></span></span>
      <span class="corrente">${esc(f.corrente)}</span>
      ${f.auto ? '<span><span class="selo auto">Perfil gerado automaticamente</span></span>' : ''}
    </button>`).join('');
}

function tituloConv(c) {
  if (c.tipo === 'debate') return c.tema;
  const f = porId(c.participantes[0]);
  const prim = c.mensagens.find(m => m.autor === 'user');
  return (f?.nome || '?') + (prim ? ' — ' + cortar(prim.texto, 50) : '');
}

/* ---------- Interface: conversa ---------- */
function abrir(conv) {
  if (conv !== atual) pararVoz();
  atual = conv;
  store.set('atual', conv?.id || null);
  $('#ecra-inicio').hidden = !!conv;
  $('#ecra-conv').hidden = !conv;
  $('#lateral').classList.remove('aberta');
  desenharListas();
  if (!conv) return;
  const fs = conv.participantes.map(porId).filter(Boolean);
  $('#conv-titulo').innerHTML = conv.tipo === 'debate'
    ? `<span class="pilha">${fs.map(f => avatar(f)).join('')}</span><div><h2>${esc(conv.tema)}</h2><p>Debate entre ${esc(fs.map(f => f.nome).join(', '))}</p></div>`
    : `${avatar(fs[0], 'grande')}<div><h2>${esc(fs[0].nome)}</h2><p>${esc(fs[0].datas)} · ${esc(fs[0].corrente)}</p></div>`;
  $('#debate-ctl').hidden = conv.tipo !== 'debate';
  $('#entrada').placeholder = conv.tipo === 'debate'
    ? 'Intervir como moderador (escreva ou dite). Se nomear um participante, é ele que responde.'
    : `Escreva ou dite a sua pergunta a ${fs[0].nome}…`;
  temasConversa = conv.tipo === 'conversa' && !conv.mensagens.length ? { id: conv.id, lista: sugerirTemas(conv.participantes, 4) } : null;
  desenharMensagens();
  indicador();
  atualizarBotaoVoz();
}

function apresentacao(f) {
  return `<div class="msg fil">${avatar(f)}<div class="balao">
    <div class="quem">${esc(f.nome)} <span>· apresentação</span></div>
    <div class="fala"><p>${esc(f.resumo)}</p></div>
    <ol class="refs">${(f.obras || []).map(o => refHTML({ ...o, classe: 'P', n: o.id }, f)).join('')}${(f.bibliografia || []).map(b => refHTML({ ...b, classe: 'B', n: b.id }, f)).join('')}</ol>
    <details class="processo"><summary>Como funcionam as fontes</summary><p class="ajuda">Em cada resposta, ${esc(f.nome)} só pode apoiar-se nestas fontes e nos estudos que a aplicação encontra no momento no OpenAlex, uma base aberta com mais de 250 milhões de trabalhos académicos. As referências mostradas vêm sempre das bases de dados, nunca do texto do modelo: se o modelo inventar uma referência, ela é rejeitada e assinalada.</p></details>
  </div></div>`;
}

function falaHTML(m) {
  const mapa = Object.fromEntries((m.refs || []).map(r => [r.id, r.n]));
  let h = esc(m.texto)
    .replace(/\s*\[([PAB]\d+(?:\s*,\s*[PAB]\d+)*)\]/g, (x, ids) => '<sup>' + ids.split(/\s*,\s*/).map(id => mapa[id] ? `<a href="#r-${m.id}-${mapa[id]}" title="Ver referência">${mapa[id]}</a>` : '').join('') + '</sup>')
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  return h.split(/\n{2,}/).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
}

function refHTML(r, f, msgId) {
  const doiLink = r.doi ? ` <a href="https://doi.org/${esc(r.doi)}" target="_blank" rel="noopener">doi.org/${esc(r.doi)}</a>` : (r.url ? ` <a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.url.replace(/^https?:\/\//, ''))}</a>` : '');
  let corpo, selo;
  if (r.classe === 'P') {
    corpo = `${esc(f.nome)}, <i>${esc(r.titulo)}</i> (${esc(r.ano)}).`;
    selo = f.auto ? '<span class="selo-v aviso">obra indicada pelo modelo, por confirmar</span>' : '<span class="selo-v primaria">obra do próprio</span>';
  } else if (r.classe === 'B') {
    corpo = `${esc(r.autores)} (${esc(r.ano)}). <i>${esc(r.titulo)}</i>. ${esc(r.fonte)}.${doiLink}`;
    selo = f.auto ? '<span class="selo-v ok">registo OpenAlex</span>' : (r.doi ? '<span class="selo-v ok">DOI verificado</span>' : '<span class="selo-v ok">enciclopédia com revisão por pares</span>');
  } else {
    corpo = `${esc(r.autores || 'Autor desconhecido')} (${esc(r.ano)}). ${esc(r.titulo)}.${r.fonte ? ' <i>' + esc(r.fonte) + '</i>.' : ''}${doiLink}`;
    selo = `<span class="selo-v ok">registo ${esc(r.base)}${r.citacoes ? ' · citado ' + r.citacoes + ' vezes' : ''}</span>`;
  }
  const ancora = msgId ? ` id="r-${msgId}-${r.n}"` : '';
  return `<li${ancora}><span class="n">${esc(r.n)}</span><span>${corpo} ${selo}${r.sustenta ? `<span class="sustenta">${esc(r.sustenta)}</span>` : ''}</span></li>`;
}

function processoHTML(m) {
  const p = m.processo; if (!p) return '';
  const usados = new Set((m.refs || []).map(r => r.id));
  return `<details class="processo"><summary>Como chegou a esta resposta</summary><ol class="passos">
    <li><b>1. Definiu o que procurar${p.preparado ? ' (pesquisa feita para todos os participantes ao mesmo tempo)' : ''}</b><ul>${p.pesquisas.map(s => `<li>«${esc(s.q)}» em ${esc(s.base)}: ${s.n} resultado${s.n === 1 ? '' : 's'}</li>`).join('')}</ul></li>
    <li><b>2. Leu os resumos dos estudos encontrados</b><ul>${p.encontrados.length ? p.encontrados.map(e => `<li class="${usados.has(e.id) ? 'usado' : ''}">${esc(e.autores)} (${esc(e.ano)}), ${esc(e.titulo)}${usados.has(e.id) ? ' <strong>· usado</strong>' : ''}</li>`).join('') : '<li>Nenhum estudo encontrado; usou só as fontes de referência.</li>'}</ul></li>
    <li><b>3. Respondeu em personagem, só com fontes da lista</b><ul><li>${m.refs.length} fonte${m.refs.length === 1 ? '' : 's'} citada${m.refs.length === 1 ? '' : 's'}.</li>${p.rejeitados.length ? `<li class="erro">Referências inventadas pelo modelo e rejeitadas: ${esc(p.rejeitados.join(', '))}</li>` : '<li>Nenhuma referência inventada.</li>'}</ul></li>
  </ol>${p.extrapolacao && !/^nada a assinalar/i.test(p.extrapolacao) ? `<div class="extrapolacao"><strong>O que é interpretação:</strong> ${esc(p.extrapolacao)}</div>` : ''}</details>`;
}

function mensagemHTML(m) {
  if (m.autor === 'user' || m.autor === 'moderador') {
    return `<div class="msg ${m.autor}"><div class="balao">${m.autor === 'moderador' ? '<div class="quem">Moderador</div>' : ''}<div>${esc(m.texto).replace(/\n/g, '<br>')}</div></div></div>`;
  }
  const f = porId(m.autor) || { nome: m.autor, cor: '#555' };
  if (m.erro) return `<div class="msg fil">${avatar(f)}<div class="balao"><div class="quem">${esc(f.nome)}</div><p class="erro">${esc(m.texto)}</p><button type="button" class="ligacao" data-repetir="${esc(m.autor)}">Tentar de novo</button></div></div>`;
  return `<div class="msg fil">${avatar(f)}<div class="balao">
    <div class="quem">${esc(f.nome)}${sintese ? `<button type="button" class="ouvir${leitura?.msg === m.id ? ' a-ler' : ''}" data-ouvir="${esc(m.id)}" title="${esc(notaVoz(m.autor))}">${leitura?.msg === m.id ? 'Parar' : 'Ouvir'}</button>` : ''}</div>
    <div class="fala">${falaHTML(m)}</div>
    ${m.refs?.length ? `<ol class="refs">${m.refs.map(r => refHTML(r, f, m.id)).join('')}</ol>` : '<p class="ajuda">Esta intervenção não citou fontes.</p>'}
    ${processoHTML(m)}
  </div></div>`;
}

function desenharMensagens() {
  const c = atual; if (!c) return;
  let h = '';
  if (c.tipo === 'conversa') h += apresentacao(porId(c.participantes[0]));
  if (c.tipo === 'conversa' && !c.mensagens.length && temasConversa?.id === c.id) {
    const f = porId(c.participantes[0]);
    h += `<div class="msg fil"><span class="avatar" style="visibility:hidden"></span><div class="balao">
      <div class="quem">Por onde começar? <span>· temas que ${esc(f.nome)} tratou</span></div>
      <div class="temas-conversa">${temasConversa.lista.map(t => `<button type="button" data-tema="${esc(t.t)}">${esc(t.t)}</button>`).join('')}</div>
      <button type="button" class="ligacao" data-outros-temas>Outros temas</button>
    </div></div>`;
  }
  h += c.mensagens.map(mensagemHTML).join('');
  $('#mensagens').innerHTML = h;
  const box = $('#mensagens'); box.scrollTop = box.scrollHeight;
}

function estado(t) {
  const el = $('#estado');
  if (!t) { el.hidden = true; return; }
  el.hidden = false;
  el.innerHTML = `<span class="pontos"><i></i><i></i><i></i></span><span>${esc(t)}…</span>`;
}

function bloquear(sim) {
  ocupado = sim;
  ['#btn-enviar', '#btn-proxima', '#btn-ronda'].forEach(s => $(s).disabled = sim);
  $('#btn-parar').hidden = !sim || atual?.tipo !== 'debate';
  indicador();
}

/* ---------- Ações ---------- */
function novaConversa(filId) {
  const existente = convs.filter(c => c.tipo === 'conversa' && c.participantes[0] === filId && c.mensagens.length === 0)[0];
  const c = existente || { id: uid(), tipo: 'conversa', participantes: [filId], mensagens: [], criado: Date.now(), atualizado: Date.now() };
  if (!existente) { convs.push(c); guardarConvs(); }
  abrir(c);
  $('#entrada').focus();
}

function proximoOrador(c, texto) {
  if (texto) {
    const low = texto.toLowerCase();
    const nomeado = c.participantes.find(id => { const f = porId(id); return f && f.nome.split(/\s+/).filter(p => p.length > 3).some(p => low.includes(p.toLowerCase())); });
    if (nomeado) return nomeado;
  }
  const falas = c.mensagens.filter(m => c.participantes.includes(m.autor) && !m.erro);
  const ultimo = falas.at(-1)?.autor;
  const i = ultimo ? (c.participantes.indexOf(ultimo) + 1) % c.participantes.length : 0;
  return c.participantes[i];
}

async function intervir(filId) {
  const c = atual;
  if (!temAcesso()) { abrirDefs(); toast('Primeiro cole a sua chave Gemini gratuita.'); return false; }
  // Uma nova tentativa substitui os avisos de erro anteriores.
  if (c.mensagens.some(m => m.erro)) { c.mensagens = c.mensagens.filter(m => !m.erro); pendentes.delete(c.id); desenharMensagens(); }
  bloquear(true);
  let ok = false;
  try {
    let m = null;
    // Se a intervenção já foi preparada em segundo plano, usa-a (imediato ou quase).
    const p = pendentes.get(c.id);
    if (p && p.base === c.mensagens.length && p.autor === filId && p.estado !== 'erro') {
      if (p.estado !== 'pronto') estado(`${porId(filId).nome} está a terminar de pensar`);
      try { m = await p.promessa; } catch { m = null; }
    }
    pendentes.delete(c.id);
    if (!m) m = await gerar(c, filId);
    m.t = Date.now();
    c.mensagens.push(m);
    ok = true;
    anunciarParaVoz(c, m);
    return true;
  } catch (e) {
    if (e.semChave) { abrirDefs(); return false; }
    c.mensagens.push({ id: uid(), autor: filId, t: Date.now(), erro: true, texto: e.message });
    return false;
  } finally {
    c.atualizado = Date.now(); guardarConvs();
    estado(''); bloquear(false);
    if (c === atual) desenharMensagens();
    desenharListas();
    if (ok && c.tipo === 'debate' && !parar) antecipar(c);
    indicador();
  }
}

async function enviar(ev) {
  ev.preventDefault();
  if (ocupado || !atual) return;
  pararDitado();
  const texto = $('#entrada').value.trim();
  if (atual.tipo === 'conversa') {
    if (!texto) return;
    if (!temAcesso()) { abrirDefs(); toast('Primeiro cole a sua chave Gemini gratuita.'); return; }
    atual.mensagens.push({ id: uid(), autor: 'user', texto, t: Date.now() });
    $('#entrada').value = '';
    desenharMensagens();
    await intervir(atual.participantes[0]);
  } else {
    if (texto) { atual.mensagens.push({ id: uid(), autor: 'moderador', texto, t: Date.now() }); $('#entrada').value = ''; desenharMensagens(); }
    await intervir(proximoOrador(atual, texto));
  }
}

async function ronda() {
  if (ocupado || !atual) return;
  parar = false;
  const c = atual;
  for (let i = 0; i < c.participantes.length; i++) {
    if (parar || c !== atual) break;
    const ok = await intervir(proximoOrador(c));
    if (!ok) break;
  }
  parar = false;
}

/* ---------- Diálogos ---------- */
function abrirDefs() {
  $('#defs-proxy').hidden = !CFG.PROXY_URL;
  $('#f-chave').value = defs.chave;
  $('#f-openalex').value = defs.openalex;
  $('#f-extensao').value = defs.extensao;
  preencherModelos();
  $('#dlg-defs').showModal();
}
function preencherModelos() {
  const lista = defs.modelos?.length ? defs.modelos : (defs.modelo ? [defs.modelo] : []);
  $('#f-modelo').innerHTML = lista.length
    ? lista.map(n => `<option ${n === defs.modelo ? 'selected' : ''}>${esc(n)}</option>`).join('')
    : '<option value="">Escolhido automaticamente</option>';
}

$('#btn-modelos').addEventListener('click', async () => {
  const chaveAntes = defs.chave;
  defs.chave = $('#f-chave').value.trim();
  if (!temAcesso()) { toast('Cole primeiro a chave.'); defs.chave = chaveAntes; return; }
  $('#btn-modelos').disabled = true;
  try {
    defs.modelos = await listarModelos();
    if (!defs.modelos.includes(defs.modelo)) defs.modelo = melhorModelo(defs.modelos);
    preencherModelos();
    toast(`${defs.modelos.length} modelos disponíveis. A chave funciona.`);
  } catch (e) { toast(e.message, 6000); defs.chave = chaveAntes; }
  $('#btn-modelos').disabled = false;
});

$('#dlg-defs').addEventListener('close', () => {
  if ($('#dlg-defs').returnValue !== 'ok') return;
  const novaChave = $('#f-chave').value.trim();
  if (novaChave !== defs.chave) { defs.modelos = []; defs.modelo = ''; }
  defs.chave = novaChave;
  defs.openalex = $('#f-openalex').value.trim();
  defs.extensao = $('#f-extensao').value;
  if ($('#f-modelo').value) defs.modelo = $('#f-modelo').value;
  store.set('defs', defs);
  toast('Definições guardadas.');
});

/* ---------- Temas: mudam sempre e adaptam-se aos filósofos escolhidos ---------- */
const baralhar = a => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };

function sugerirTemas(ids, n) {
  const banco = window.TEMAS || [];
  const vistos = store.get('temasVistos', []);
  const pontos = t => ids.filter(id => t.f.includes(id)).length;
  // Temas que os escolhidos realmente trataram (num debate, pelo menos dois deles).
  const minimo = Math.min(ids.length, 2);
  let cand = ids.length ? banco.filter(t => pontos(t) >= minimo) : banco;
  if (cand.length < n && ids.length) cand = banco.filter(t => pontos(t) >= 1);
  if (cand.length < n) cand = banco;
  // Evitar os que já apareceram há pouco, enquanto houver alternativas.
  const novos = cand.filter(t => !vistos.includes(t.t));
  const escolha = baralhar(novos.length >= n ? novos : cand).slice(0, n);
  store.set('temasVistos', [...escolha.map(t => t.t), ...vistos].slice(0, 30));
  return escolha;
}

function mostrarSugestoesDebate() {
  const ids = [...document.querySelectorAll('#escolha-fil input:checked')].map(i => i.value);
  const lista = sugerirTemas(ids, 6);
  const nomes = ids.map(id => porId(id)?.nome.split(' ').at(-1)).filter(Boolean);
  $('#sugestoes-nota').textContent = ids.length >= 2 ? `Temas tratados por ${nomes.slice(0, -1).join(', ')} e ${nomes.at(-1)}:` : ids.length === 1 ? `Temas tratados por ${nomes[0]}:` : 'Sugestões (escolha os participantes para as adaptar):';
  $('#sugestoes').innerHTML = lista.map(t => `<button type="button">${esc(t.t)}</button>`).join('');
}

function abrirDebate() {
  $('#f-tema').value = '';
  $('#f-contexto').value = '';
  $('#escolha-fil').innerHTML = todos().map(f => `<label>${avatar(f)}<input type="checkbox" value="${esc(f.id)}">${esc(f.nome)}</label>`).join('');
  mostrarSugestoesDebate();
  $('#dlg-debate').showModal();
}
$('#escolha-fil').addEventListener('change', mostrarSugestoesDebate);
$('#btn-outros-temas').addEventListener('click', mostrarSugestoesDebate);
$('#sugestoes').addEventListener('click', e => { if (e.target.matches('button')) $('#f-tema').value = e.target.textContent; });
$('#dlg-debate').addEventListener('close', () => pararDitado());
$('#form-debate').addEventListener('submit', e => {
  if (e.submitter?.value !== 'ok') return;
  const tema = $('#f-tema').value.trim();
  const contexto = $('#f-contexto').value.trim();
  const part = [...document.querySelectorAll('#escolha-fil input:checked')].map(i => i.value);
  if (!tema) { e.preventDefault(); toast('Escreva ou dite o tema do debate.'); return; }
  if (part.length < 2 || part.length > 5) { e.preventDefault(); toast('Escolha entre 2 e 5 participantes.'); return; }
  const abertura = `Bem-vindos. O tema de hoje: ${tema}` + (contexto ? `\n\nEnquadramento: ${contexto}` : '');
  const c = { id: uid(), tipo: 'debate', tema, contexto, participantes: part, mensagens: [{ id: uid(), autor: 'moderador', texto: abertura, t: Date.now() }], criado: Date.now(), atualizado: Date.now() };
  convs.push(c); guardarConvs();
  abrir(c);
  if (temAcesso()) intervir(proximoOrador(c));
  else { abrirDefs(); toast('Para o debate começar, cole a sua chave Gemini gratuita.'); }
});

/* Outro pensador: perfil gerado pelo Gemini + bibliografia do OpenAlex */
const ESQ_PERFIL = {
  type: 'OBJECT',
  properties: {
    reconhecido: { type: 'BOOLEAN' }, nome: { type: 'STRING' }, datas: { type: 'STRING' }, lugar: { type: 'STRING' },
    corrente: { type: 'STRING' }, pesquisa: { type: 'STRING' }, resumo: { type: 'STRING' }, voz: { type: 'STRING' },
    ideias: { type: 'ARRAY', items: { type: 'STRING' } }, adversarios: { type: 'STRING' }, horizonte: { type: 'STRING' },
    obras: { type: 'ARRAY', items: { type: 'OBJECT', properties: { titulo: { type: 'STRING' }, ano: { type: 'STRING' } }, required: ['titulo', 'ano'] } }
  },
  required: ['reconhecido', 'nome', 'datas', 'lugar', 'corrente', 'pesquisa', 'resumo', 'voz', 'ideias', 'adversarios', 'horizonte', 'obras']
};
const SYS_PERFIL = `És um historiador da filosofia rigoroso. Recebes o nome de um pensador e constróis o seu perfil, em português europeu, para uma simulação de conversa.
Se não reconheceres com segurança um pensador real com esse nome, devolve reconhecido=false e campos vazios.
- pesquisa: o nome como aparece na literatura académica em inglês.
- voz: como fala e argumenta (temperamento, estilo, tiques), 3 a 5 frases.
- ideias: 5 a 7 teses centrais, fiéis à obra.
- horizonte: até quando viveu e o que não podia saber. Se estiver vivo, diz que é um pensador vivo e que a simulação não fala por ele.
- obras: 3 a 7 obras principais, com o ano da primeira edição. Só obras de que tenhas a certeza que existem.`;

$('#form-fil').addEventListener('submit', async e => {
  if (e.submitter?.value !== 'ok') return;
  e.preventDefault();
  const nome = $('#f-nome').value.trim();
  if (!nome) return;
  if (!temAcesso()) { $('#dlg-fil').close(); abrirDefs(); toast('Primeiro cole a sua chave Gemini gratuita.'); return; }
  const btn = $('#btn-criar-fil'); btn.disabled = true;
  const est = $('#fil-estado');
  try {
    est.textContent = 'O Gemini está a construir o perfil…';
    const p = await gemini(SYS_PERFIL, `Pensador: ${nome}`, ESQ_PERFIL, 0.3);
    if (!p.reconhecido) { est.textContent = 'Não encontrei com segurança um pensador com esse nome. Experimente o nome completo.'; return; }
    est.textContent = 'A procurar estudos académicos no OpenAlex…';
    let estudos = [];
    try { estudos = (await openAlex(p.pesquisa || p.nome, 'type:book|book-chapter|article', 10)).filter(o => o.doi).slice(0, 4); }
    catch { try { estudos = (await crossref(p.pesquisa || p.nome, 10)).slice(0, 4); } catch {} }
    const cores = ['#6b4f8a', '#2f6b4f', '#8a4f2f', '#2f4f8a', '#7a2f5a', '#4f6b2f'];
    const f = {
      id: 'p-' + uid(), auto: true, cor: cores[personalizados.length % cores.length],
      nome: p.nome, datas: p.datas, lugar: p.lugar, corrente: p.corrente, pesquisa: p.pesquisa, resumo: p.resumo, voz: p.voz,
      ideias: p.ideias, adversarios: p.adversarios, horizonte: p.horizonte,
      obras: (p.obras || []).slice(0, 7).map((o, i) => ({ id: 'P' + (i + 1), titulo: o.titulo, ano: o.ano })),
      bibliografia: estudos.map((o, i) => ({ id: 'B' + (i + 1), autores: o.autores, ano: o.ano, titulo: o.titulo, fonte: o.fonte, doi: o.doi, tipo: 'Encontrado no ' + o.base }))
    };
    personalizados.push(f); store.set('personalizados', personalizados);
    $('#dlg-fil').close();
    novaConversa(f.id);
    if (!estudos.length) toast('Perfil criado, mas não encontrei estudos académicos sobre este pensador nas bases abertas.', 7000);
  } catch (err) { est.textContent = err.message; }
  finally { btn.disabled = false; }
});

/* Exportar em Markdown */
function exportar() {
  const c = atual; if (!c) return;
  const linhas = [`# ${c.tipo === 'debate' ? 'Debate: ' + c.tema : 'Conversa com ' + porId(c.participantes[0])?.nome}`, '',
    `Participantes: ${c.participantes.map(id => porId(id)?.nome).join(', ')}  `, `Data: ${new Date(c.criado).toLocaleString('pt-PT')}  `,
    'Gerado com Ágora (Gemini + OpenAlex). As falas são uma simulação; as referências vêm de bases de dados académicas.', ''];
  for (const m of c.mensagens) {
    if (m.erro) continue;
    const quem = nomeAutor(m);
    const mapa = Object.fromEntries((m.refs || []).map(r => [r.id, r.n]));
    const txt = m.texto.replace(/\s*\[([PAB]\d+(?:\s*,\s*[PAB]\d+)*)\]/g, (x, ids) => ' [' + ids.split(/\s*,\s*/).map(id => mapa[id]).filter(Boolean).join(', ') + ']');
    linhas.push(`**${quem}:** ${txt}`, '');
    if (m.refs?.length) {
      const f = porId(m.autor);
      m.refs.forEach(r => {
        const ref = r.classe === 'P' ? `${f?.nome}, *${r.titulo}* (${r.ano})` : `${r.autores} (${r.ano}). ${r.classe === 'B' ? '*' + r.titulo + '*' : r.titulo}. ${r.fonte}.`;
        linhas.push(`> ${r.n}. ${ref}${r.doi ? ' https://doi.org/' + r.doi : r.url && r.classe === 'B' ? ' ' + r.url : ''}`);
      });
      if (m.processo?.extrapolacao && !/^nada a assinalar/i.test(m.processo.extrapolacao)) linhas.push(`>`, `> *Interpretação:* ${m.processo.extrapolacao}`);
      linhas.push('');
    }
  }
  $('#export-texto').value = linhas.join('\n');
  $('#dlg-export').showModal();
}
$('#btn-copiar').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText($('#export-texto').value); toast('Copiado.'); }
  catch { $('#export-texto').select(); toast('Selecionei o texto: use Cmd+C ou Ctrl+C.'); }
});
$('#btn-descarregar').addEventListener('click', () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([$('#export-texto').value], { type: 'text/markdown' }));
  a.download = (atual?.tipo === 'debate' ? 'debate' : 'conversa') + '-' + new Date().toISOString().slice(0, 10) + '.md';
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
});

/* ---------- Vozes: leitura em voz alta com as vozes do próprio browser (grátis, sem quota) ---------- */
const sintese = 'speechSynthesis' in window ? window.speechSynthesis : null;
const NOMES_M = /(felipe|daniel|diogo|duarte|eddy|reed|rocko|grandpa|ricardo|ant[oó]nio|jorge|thomas|male|masculin)/i;
const NOMES_F = /(joana|catarina|luciana|fernanda|helena|raquel|francisca|flo\b|sandy|shelley|grandma|maria|google|female|feminin)/i;
let vozesPt = [];
let leitura = null;   // { msg, n }: o que está a ser lido
let filaVoz = [];     // ids de mensagens à espera de ser lidas (modo automático)
let nLeitura = 0;

function carregarVozes() {
  if (!sintese) return;
  const pt = sintese.getVoices().filter(v => /^pt/i.test(v.lang));
  vozesPt = [...pt.filter(v => /pt[-_]PT/i.test(v.lang)), ...pt.filter(v => !/pt[-_]PT/i.test(v.lang))];
}
if (sintese) { carregarVozes(); sintese.addEventListener?.('voiceschanged', carregarVozes); }

const perfilVoz = id => (window.VOZES || {})[id] || { genero: '', tom: 1, ritmo: 1 };
function notaVoz(id) {
  const n = perfilVoz(id).nota;
  return 'Voz interpretada, não é a voz real.' + (n ? ' ' + n : '');
}
function vozPara(id, conv) {
  const p = perfilVoz(id);
  const genero = v => NOMES_M.test(v.name) ? 'm' : NOMES_F.test(v.name) ? 'f' : '';
  const ePT = v => /pt[-_]PT/i.test(v.lang);
  const iguais = vozesPt.filter(v => genero(v) === p.genero);
  const lista = iguais.filter(ePT).length ? iguais.filter(ePT) : iguais.length ? iguais : vozesPt.filter(ePT).length ? vozesPt.filter(ePT) : vozesPt;
  if (!lista.length) return null;
  // Filósofos do mesmo género ficam com vozes diferentes sempre que o aparelho tem várias.
  const mesmos = (conv?.participantes || Object.keys(window.VOZES || {})).filter(k => perfilVoz(k).genero === p.genero);
  return lista[Math.max(0, mesmos.indexOf(id)) % lista.length];
}
function textoParaLer(t) {
  return String(t || '').replace(/\s*\[[PAB]\d+(?:\s*,\s*[PAB]\d+)*\]/g, '').replace(/\*+/g, '').replace(/\s+/g, ' ').trim();
}
function dividirFrases(t) {
  const pedacos = t.match(/[^.!?…;:]+[.!?…;:]*["»”)]*\s*/g) || [];
  const frases = [];
  // Não corta depois de iniciais ou abreviaturas: «G. W. F. Hegel», «séc. XIX», «a.C.», «cf.».
  for (const p of pedacos) {
    const ant = frases.at(-1);
    if (ant && /(^|[\s(])([A-ZÀ-Ý]|[a-zà-ý]{1,3}|a\.C|d\.C|séc|cap|pág|vol|Sr|Sra|Dr|St)\.\s*$/.test(ant)) frases[frases.length - 1] = ant + p;
    else frases.push(p);
  }
  return frases;
}
function marcarLeitura() {
  document.querySelectorAll('[data-ouvir]').forEach(b => {
    const ativo = leitura?.msg === b.dataset.ouvir;
    b.classList.toggle('a-ler', ativo); b.textContent = ativo ? 'Parar' : 'Ouvir';
  });
}
function pararVoz() {
  nLeitura++; filaVoz = []; leitura = null;
  sintese?.cancel(); marcarLeitura();
}
function lerMensagem(conv, msgId) {
  const m = conv?.mensagens.find(x => x.id === msgId);
  if (!sintese || !m || m.erro) return;
  const p = perfilVoz(m.autor), voz = vozPara(m.autor, conv), n = ++nLeitura;
  sintese.cancel();
  leitura = { msg: m.id }; marcarLeitura();
  // Frase a frase: evita o corte de textos longos no Chrome e permite pausas próprias de cada filósofo.
  const frases = dividirFrases(textoParaLer(m.texto));
  const guardadas = [];
  const seguinte = i => {
    if (n !== nLeitura) return;
    if (i >= frases.length) {
      leitura = null; marcarLeitura();
      const prox = filaVoz.shift();
      if (prox) lerMensagem(atual, prox);
      return;
    }
    const u = new SpeechSynthesisUtterance(frases[i].trim());
    u.lang = voz?.lang || 'pt-PT'; try { if (voz) u.voice = voz; } catch {}
    u.pitch = p.tom || 1; u.rate = p.ritmo || 1;
    u.onend = () => setTimeout(() => seguinte(i + 1), /[.!?…]["»”)]*\s*$/.test(frases[i]) ? (p.pausa || 150) : 40);
    u.onerror = e => { if (e.error !== 'interrupted' && e.error !== 'canceled') seguinte(i + 1); };
    guardadas.push(u); // evita que o browser descarte a frase antes de a acabar
    try { sintese.speak(u); } catch { leitura = null; marcarLeitura(); }
  };
  seguinte(0);
}
function vozAuto() { return !!defs.vozAuto && !!sintese; }
function atualizarBotaoVoz() {
  const b = $('#btn-voz'); if (!b) return;
  b.hidden = !sintese || !atual;
  b.setAttribute('aria-pressed', vozAuto() ? 'true' : 'false');
  b.textContent = vozAuto() ? 'Voz: ligada' : 'Voz: desligada';
}
function anunciarParaVoz(conv, m) {
  if (!vozAuto() || conv !== atual || !m || m.erro) return;
  // A voz nunca pode interromper o debate: qualquer falha fica por aqui.
  try { if (leitura) filaVoz.push(m.id); else lerMensagem(conv, m.id); } catch { leitura = null; }
}

/* ---------- Ditado por voz ----------
   1.º o reconhecimento de voz do próprio browser (Chrome, Edge, Safari): grátis, sem chave.
   2.º se não existir ou falhar: grava o áudio e o Gemini transcreve-o (usa a mesma quota grátis). */
const Reconhecimento = window.SpeechRecognition || window.webkitSpeechRecognition;
let semNativo = !Reconhecimento;
let ditadoAtivo = null; // { botao, parar }

function pararDitado() { ditadoAtivo?.parar(); }

function marcarMic(botao, ligado) {
  botao.classList.toggle('ativo', ligado);
  botao.setAttribute('aria-pressed', ligado ? 'true' : 'false');
  if (!ligado && ditadoAtivo?.botao === botao) ditadoAtivo = null;
}

function juntarTexto(campo, texto) {
  texto = String(texto || '').trim(); if (!texto) return;
  const antes = campo.value.replace(/\s+$/, '');
  campo.value = antes ? antes + ' ' + texto : texto;
}

function ditadoNativo(botao, campo) {
  const rec = new Reconhecimento();
  rec.lang = 'pt-PT'; rec.continuous = true; rec.interimResults = true;
  const base = campo.value.replace(/\s+$/, '');
  let finais = '', recorrer = false;
  rec.onresult = ev => {
    let provisorio = '';
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const r = ev.results[i];
      if (r.isFinal) finais += r[0].transcript.trim() + ' ';
      else provisorio += r[0].transcript;
    }
    campo.value = [base, (finais + provisorio).trim()].filter(Boolean).join(' ');
  };
  rec.onerror = ev => {
    if (['network', 'service-not-allowed', 'language-not-supported'].includes(ev.error)) { semNativo = true; recorrer = true; }
    else if (ev.error === 'not-allowed') toast('O browser não deu acesso ao microfone. Autorize-o nas definições do site.', 6000);
    else if (ev.error === 'no-speech') toast('Não ouvi nada. Tente outra vez.');
  };
  rec.onend = () => { marcarMic(botao, false); if (recorrer) ditadoGemini(botao, campo); };
  try { rec.start(); } catch { semNativo = true; ditadoGemini(botao, campo); return; }
  marcarMic(botao, true);
  ditadoAtivo = { botao, parar: () => { try { rec.stop(); } catch {} } };
  toast('A ouvir… Fale e carregue outra vez no microfone para terminar.');
}

async function ditadoGemini(botao, campo) {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) { toast('Este browser não permite ditado. Experimente o Chrome, o Edge ou o Safari.', 6000); return; }
  if (!temAcesso()) { abrirDefs(); toast('Neste browser, o ditado usa o Gemini: cole primeiro a sua chave gratuita.', 6000); return; }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch { toast('O browser não deu acesso ao microfone. Autorize-o nas definições do site.', 6000); return; }
  const tipo = ['audio/ogg;codecs=opus', 'audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find(t => MediaRecorder.isTypeSupported?.(t)) || '';
  const rec = new MediaRecorder(stream, tipo ? { mimeType: tipo } : undefined);
  const partes = [];
  rec.ondataavailable = e => { if (e.data.size) partes.push(e.data); };
  rec.onstop = async () => {
    stream.getTracks().forEach(t => t.stop());
    marcarMic(botao, false);
    botao.classList.add('a-transcrever');
    try {
      const blob = new Blob(partes, { type: rec.mimeType || tipo || 'audio/webm' });
      if (blob.size < 1500) { toast('A gravação ficou demasiado curta.'); return; }
      const b64 = await new Promise((ok, erro) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = erro; r.readAsDataURL(blob); });
      toast('A transcrever…');
      const r = await gemini('Transcreves áudio com fidelidade, em português europeu. Não respondes ao conteúdo nem o comentas: só o transcreves.',
        [{ text: 'Transcreve este áudio.' }, { inlineData: { mimeType: blob.type.split(';')[0], data: b64 } }],
        { type: 'OBJECT', properties: { texto: { type: 'STRING' } }, required: ['texto'] }, 0);
      juntarTexto(campo, r.texto);
    } catch (e) { toast(e.message, 6000); }
    finally { botao.classList.remove('a-transcrever'); }
  };
  rec.start();
  marcarMic(botao, true);
  ditadoAtivo = { botao, parar: () => { if (rec.state !== 'inactive') rec.stop(); } };
  setTimeout(() => { if (rec.state !== 'inactive') rec.stop(); }, 120000); // máximo 2 minutos
  toast('A gravar… Fale e carregue outra vez no microfone para terminar.');
}

document.addEventListener('click', e => {
  const b = e.target.closest('.mic');
  if (!b) return;
  e.preventDefault();
  if (b.classList.contains('a-transcrever')) return;
  if (ditadoAtivo) { const mesmo = ditadoAtivo.botao === b; pararDitado(); if (mesmo) return; }
  const campo = document.getElementById(b.dataset.alvo);
  if (campo) (semNativo ? ditadoGemini : ditadoNativo)(b, campo);
});

/* ---------- Eventos ---------- */
$('#btn-voz').addEventListener('click', () => {
  defs.vozAuto = !defs.vozAuto; store.set('defs', defs);
  if (!defs.vozAuto) pararVoz();
  else toast('Cada nova intervenção vai ser lida em voz alta. As vozes são interpretações, não as vozes reais.', 5000);
  atualizarBotaoVoz();
});
document.addEventListener('click', e => {
  const ouvir = e.target.closest('[data-ouvir]');
  if (ouvir) { if (leitura?.msg === ouvir.dataset.ouvir) pararVoz(); else { filaVoz = []; lerMensagem(atual, ouvir.dataset.ouvir); } return; }
  const rep = e.target.closest('[data-repetir]');
  if (rep) { if (!ocupado && atual) intervir(rep.dataset.repetir); return; }
  const tema = e.target.closest('[data-tema]');
  if (tema) { $('#entrada').value = tema.dataset.tema; $('#entrada').focus(); return; }
  if (e.target.closest('[data-outros-temas]') && atual) {
    temasConversa = { id: atual.id, lista: sugerirTemas(atual.participantes, 4) };
    desenharMensagens(); return;
  }
  const fil = e.target.closest('[data-fil]');
  if (fil && !ocupado) { novaConversa(fil.dataset.fil); return; }
  const cv = e.target.closest('[data-conv]');
  if (cv && !ocupado) { abrir(convs.find(c => c.id === cv.dataset.conv)); }
});
$('#inicio').addEventListener('click', e => { e.preventDefault(); if (!ocupado) abrir(null); });
$('#btn-debate').addEventListener('click', abrirDebate);
$('#btn-debate-2').addEventListener('click', abrirDebate);
$('#btn-defs').addEventListener('click', abrirDefs);
$('#btn-novo-fil').addEventListener('click', () => { $('#f-nome').value = ''; $('#fil-estado').textContent = ''; $('#dlg-fil').showModal(); });
$('#menu').addEventListener('click', () => $('#lateral').classList.toggle('aberta'));
$('#composer').addEventListener('submit', enviar);
$('#entrada').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); $('#composer').requestSubmit(); } });
$('#btn-proxima').addEventListener('click', () => { if (!ocupado && atual) intervir(proximoOrador(atual)); });
$('#btn-ronda').addEventListener('click', ronda);
$('#btn-parar').addEventListener('click', () => { parar = true; toast('O debate para depois desta intervenção.'); });
$('#btn-exportar').addEventListener('click', exportar);
$('#btn-apagar').addEventListener('click', () => {
  if (!atual || ocupado) return;
  if (!confirm('Apagar esta conversa deste browser? Não é possível desfazer.')) return;
  convs = convs.filter(c => c.id !== atual.id); guardarConvs(); abrir(null);
});

/* arranque */
desenharListas();
const ultimaId = store.get('atual', null);
const ultima = convs.find(c => c.id === ultimaId);
if (ultima) abrir(ultima);
if (!temAcesso()) setTimeout(() => toast('Para começar, abra as Definições e cole a sua chave Gemini gratuita.', 6000), 600);

/* para testes na consola */
window.agora = { gerar, montar, pesquisar, get atual() { return atual; } };
}
