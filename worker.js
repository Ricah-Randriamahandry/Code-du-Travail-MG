// Relais IA pour l'app « Code du travail » — Cloudflare Workers (offre gratuite suffisante pour démarrer)
// 1) dash.cloudflare.com → Workers & Pages → Create → Hello World → Edit code → collez ce fichier → Deploy
// 2) Settings → Variables and Secrets : ANTHROPIC_API_KEY (Secret, clé créée sur console.anthropic.com)
//    ALLOWED_ORIGIN = l'adresse exacte de votre site (ex. https://codetravail.pages.dev), MODEL (facultatif)
// 3) Copiez l'adresse du Worker dans AI_URL au début de index.html.
// Conseils : fixez une limite de dépense dans la console Anthropic et ajoutez une règle de « rate limiting » Cloudflare.
const LN = { fr: 'French', mg: 'Malagasy', en: 'English' };
const SYS = `You are an assistant for the Madagascar Labour Code (Loi n° 2024-014 du 14 août 2024). Rely ONLY on the articles provided; cite article numbers like "Article 115". If the articles do not answer the question, say so and suggest asking the Inspection du travail. Some rules depend on implementing decrees (minimum wages, public holidays): mention it when relevant. You give general information, not legal advice. Be concise and use plain language; no markdown headings.`;
const s = (v, n = 3000) => String(v || '').slice(0, n);

export default {
  async fetch(req, env) {
    const cors = { 'access-control-allow-origin': env.ALLOWED_ORIGIN || '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST,OPTIONS' };
    if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (req.method !== 'POST' || (env.ALLOWED_ORIGIN && req.headers.get('origin') !== env.ALLOWED_ORIGIN))
      return new Response('forbidden', { status: 403, headers: cors });
    let b; try { b = await req.json(); } catch { return new Response('bad request', { status: 400, headers: cors }); }

    const lang = LN[b.lang] || 'French';
    let system, messages, max = 700;
    if (b.mode === 'kw') {
      system = 'Give 4 to 8 French keywords (singular nouns, no articles) likely to appear in the Madagascar Labour Code for answering this question. Output only the keywords separated by spaces.';
      messages = [{ role: 'user', content: s(b.q, 500) }]; max = 60;
    } else if (b.mode === 'explain') {
      system = `${SYS} Explain the article below in simple ${lang}, in at most 120 words.`;
      messages = [{ role: 'user', content: `Article ${+b.n || ''}:\n${s(b.x)}` }];
    } else if (b.mode === 'translate') {
      system = `Translate this legal text faithfully into ${lang}. Keep the structure. Output only the translation.`;
      messages = [{ role: 'user', content: s(b.x) }]; max = 1500;
    } else {
      const ctx = (Array.isArray(b.ctx) ? b.ctx : []).slice(0, 6).map(a => `Article ${+a.n}:\n${s(a.x, 1500)}`).join('\n\n');
      system = `${SYS} Answer in ${lang}.\n\nARTICLES:\n${ctx}`;
      const h = (Array.isArray(b.h) ? b.h : []).slice(-6).map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: s(m.content, 1500) }));
      while (h.length && h[0].role !== 'user') h.shift();
      messages = [...h, { role: 'user', content: s(b.q, 800) }];
    }
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: env.MODEL || 'claude-haiku-5-5', max_tokens: max, system, messages }),
    });
    if (!r.ok) return new Response('{"error":1}', { status: 502, headers: { ...cors, 'content-type': 'application/json' } });
    const d = await r.json();
    return new Response(JSON.stringify({ text: d.content.map(c => c.text || '').join('') }), { headers: { ...cors, 'content-type': 'application/json' } });
  },
};
