# Ágora: conversas e debates com filósofos

**Endereço público:** https://tchasil.github.io/agora/

(Código em https://github.com/tchasil/agora. A antiga cópia em agora-filosofos.netlify.app deixou de ser atualizada.)

A Ágora é uma página web sem servidor, gratuita do princípio ao fim:

- **Gemini** (Google AI Studio, plano grátis) escreve as falas.
- **OpenAlex** e **Crossref** (bases académicas abertas e grátis) fornecem os estudos citados.
- O alojamento é grátis no **GitHub Pages**: publicar alterações não gasta nada.
- O **ditado** e a **leitura em voz alta** usam o reconhecimento e as vozes do próprio browser, sem custos.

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

## Publicar alterações (grátis)

A página é servida pelo GitHub Pages a partir do ramo `main` deste repositório. Para publicar uma alteração:

    git add -A && git commit -m "Descrição da alteração" && git push

Um ou dois minutos depois, a nova versão está em https://tchasil.github.io/agora/.

## Vozes

Cada intervenção tem um botão **Ouvir**, e o botão **Voz** no cimo da conversa lê em voz alta cada nova intervenção. As vozes são as do próprio browser e do aparelho, por isso variam de computador para computador (no Mac e no iPhone soam melhor). Nenhuma é a voz real do filósofo: o tom, o ritmo e as pausas de cada um estão em `vozes.js`, com uma nota sobre o que se sabe da maneira de falar de cada um e de onde vem essa informação.

## Quem paga o Gemini de quem abre o link?

- **Por omissão:** cada pessoa cola a sua própria chave grátis (1 minuto, com qualquer conta Google). A chave fica só no browser dela. Para si o custo é zero e ninguém gasta a sua quota.
- **Opcional:** para que ninguém precise de chave, publique o `worker.js` no Cloudflare Workers (plano grátis, sem cartão), com a sua chave guardada como segredo `GEMINI_KEY` e `ALLOWED_ORIGIN` igual ao endereço da página. Depois escreva o endereço do worker em `config.js` (`PROXY_URL`). Toda a gente passa a partilhar a sua quota grátis diária, que com muitos utilizadores se esgota depressa. Continua a não haver custos.

## Ficheiros

| Ficheiro | Conteúdo |
|---|---|
| `index.html`, `estilo.css`, `app.js` | A aplicação |
| `filosofos.js` | Perfis e bibliografia verificada dos 19 filósofos |
| `temas.js` | 60 temas filosóficos, cada um ligado aos filósofos que o trataram |
| `vozes.js` | Tom, ritmo e pausas da voz de cada filósofo, com o que se sabe sobre a maneira de falar de cada um |
| `config.js` | Endereço do intermediário opcional |
| `worker.js` | Intermediário opcional para o Cloudflare |

As conversas ficam guardadas no browser de cada pessoa e podem ser exportadas em Markdown com as referências.
