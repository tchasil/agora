/*
  Intermediário OPCIONAL para o Cloudflare Workers (plano grátis).
  Guarda a tua chave Gemini em segredo, para que quem abrir a Ágora não precise de chave.

  Configuração no painel do Cloudflare (Workers & Pages > o teu worker > Settings > Variables):
    GEMINI_KEY      (Secret)  a tua chave do Google AI Studio, SEM faturação ativada
    ALLOWED_ORIGIN  (Text)    o endereço onde publicaste a Ágora, ex.: https://teu-nome.github.io

  Rotas:  GET /models   e   POST /gemini/<modelo>
  Sem faturação no Google AI Studio e no plano grátis do Cloudflare, nunca há custos:
  quando a quota diária acaba, os pedidos falham até ao dia seguinte.
*/
export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const permitido = env.ALLOWED_ORIGIN && origin === env.ALLOWED_ORIGIN;
    const cors = {
      'Access-Control-Allow-Origin': permitido ? origin : env.ALLOWED_ORIGIN || '',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Vary': 'Origin'
    };
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (!permitido) return new Response('Origem não autorizada', { status: 403, headers: cors });

    const url = new URL(request.url);
    const base = 'https://generativelanguage.googleapis.com/v1beta';
    const headers = { 'x-goog-api-key': env.GEMINI_KEY, 'Content-Type': 'application/json' };
    let r;
    if (request.method === 'GET' && url.pathname === '/models') {
      r = await fetch(`${base}/models?pageSize=200`, { headers });
    } else {
      const m = url.pathname.match(/^\/gemini\/([\w.\-]+)$/);
      if (request.method !== 'POST' || !m) return new Response('Não encontrado', { status: 404, headers: cors });
      const corpo = await request.text();
      if (corpo.length > 200000) return new Response('Pedido demasiado grande', { status: 413, headers: cors });
      r = await fetch(`${base}/models/${m[1]}:generateContent`, { method: 'POST', headers, body: corpo });
    }
    return new Response(r.body, { status: r.status, headers: { ...cors, 'Content-Type': 'application/json' } });
  }
};
