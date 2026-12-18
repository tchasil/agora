# Ágora: conversas e debates com filósofos

**Endereço público:** https://agora-filosofos.netlify.app

A Ágora é uma página web sem servidor, gratuita do princípio ao fim:

- **Gemini** (Google AI Studio, plano grátis) escreve as falas.
- **OpenAlex** e **Crossref** (bases académicas abertas e grátis) fornecem os estudos citados.
- O alojamento é grátis no **Netlify** ou no **GitHub Pages**.

## Como as fontes são garantidas

1. Cada filósofo tem uma bibliografia de base: as obras dele, a entrada da *Stanford Encyclopedia of Philosophy* e livros académicos (Cambridge, Oxford, Routledge, Wiley, Bloomsbury). Todas as entradas foram confirmadas no Crossref ou na própria enciclopédia em dezembro de 2026.
2. Em cada resposta, a aplicação pesquisa no OpenAlex estudos publicados sobre o tema e entrega ao modelo os respetivos resumos.
3. O modelo só pode citar estas fontes, pelos seus identificadores. As referências mostradas vêm das bases de dados, nunca do texto do modelo. Se o modelo inventar uma referência, ela é rejeitada e assinalada.
4. Cada resposta tem duas secções: «Como chegou a esta resposta» (o que pesquisou, o que encontrou e o que usou) e «O que é interpretação» (o que vai além das fontes).

Os pensadores acrescentados com «+ Outro pensador» ficam marcados como *perfil gerado automaticamente*: os estudos vêm do OpenAlex, mas a lista de obras é indicada pelo modelo e não foi verificada.

## Experimentar no computador

Numa janela de Terminal, dentro desta pasta:

    python3 -m http.server 8765

Depois abra http://127.0.0.1:8765, carregue em **Definições** e cole a chave Gemini.

## Obter a chave Gemini grátis

1. Entre em https://aistudio.google.com/apikey com uma conta Google.
2. Carregue em *Create API key* e copie a chave.
3. **Não ative a faturação (billing).** Sem faturação nunca há custos: quando a quota grátis diária acaba, o Gemini deixa de responder até ao dia seguinte.

Nota: no plano grátis, o Google pode usar o que se escreve para melhorar os seus produtos. Não escreva dados pessoais nas conversas.

## Publicar e partilhar por link (grátis)

**Opção mais simples: Netlify Drop**
1. Abra https://app.netlify.com/drop e crie uma conta grátis (não pede cartão).
2. Arraste esta pasta `filosofos` para a página. Recebe logo um link para partilhar.

**Alternativa: GitHub Pages**
1. Crie um repositório público no GitHub e carregue os ficheiros desta pasta.
2. Em *Settings → Pages*, escolha o ramo `main` e a pasta raiz. O link fica `https://<utilizador>.github.io/<repositório>/`.

## Quem paga o Gemini de quem abre o link?

- **Por omissão:** cada pessoa cola a sua própria chave grátis (1 minuto, com qualquer conta Google). A chave fica só no browser dela. Para si o custo é zero e ninguém gasta a sua quota.
- **Opcional:** para que ninguém precise de chave, publique o `worker.js` no Cloudflare Workers (plano grátis, sem cartão), com a sua chave guardada como segredo `GEMINI_KEY` e `ALLOWED_ORIGIN` igual ao endereço da página. Depois escreva o endereço do worker em `config.js` (`PROXY_URL`). Toda a gente passa a partilhar a sua quota grátis diária, que com muitos utilizadores se esgota depressa. Continua a não haver custos.

## Ficheiros

| Ficheiro | Conteúdo |
|---|---|
| `index.html`, `estilo.css`, `app.js` | A aplicação |
| `filosofos.js` | Perfis e bibliografia verificada dos 19 filósofos |
| `temas.js` | 60 temas filosóficos, cada um ligado aos filósofos que o trataram |
| `config.js` | Endereço do intermediário opcional |
| `worker.js` | Intermediário opcional para o Cloudflare |

As conversas ficam guardadas no browser de cada pessoa e podem ser exportadas em Markdown com as referências.
