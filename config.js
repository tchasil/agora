/*
  Configuração da instalação.

  PROXY_URL: deixa vazio ('') para que cada pessoa use a sua própria chave Gemini
  gratuita (fica guardada só no browser dela).
  Se publicares o worker.js no Cloudflare (plano grátis), põe aqui o endereço,
  por exemplo 'https://agora-filosofos.teu-nome.workers.dev'. Assim quem abrir
  a página não precisa de chave: usa a tua quota gratuita do Gemini.
*/
window.CONFIG = {
  PROXY_URL: ''
};
