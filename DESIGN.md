# Design system do septower

Este documento orienta pessoas e agentes que alteram a interface. O objetivo é manter a identidade do jogo sem criar uma biblioteca de componentes ou uma dependência de UI.

## Produto

- Nome público: **septower** (caixa baixa).
- Linguagem: português do Brasil, frases curtas, verbos no imperativo para ações.
- Promessa: uma arena na tela grande e até sete celulares como controle, com empilhamento físico, partidas curtas e leitura imediata.
- Públicos: quem está na frente da arena e quem entra pelo celular. A primeira explicação cabe em três passos.
- Evitar nomes, fotos ou dados de pessoas reais; sátira a empresas; promessas de recurso inexistente.

## Fundamentos

Tokens canônicos ficam em `packages/design-tokens/tokens.css` e são consumidos por `apps/site` e pelas telas que optarem por adotá-los. Não duplique valores quando um token equivalente existir.

| Token | Uso |
| --- | --- |
| `--st-ink` | fundo principal e texto sobre superfícies claras |
| `--st-paper` | texto principal e superfícies claras |
| `--st-muted` | texto secundário com contraste AA |
| `--st-gold` | marca, foco e ação principal |
| `--st-gold-strong` | variação escura do dourado (peças da ilustração) |
| `--st-teal` | jogador 1 e ações de confirmação |
| `--st-violet` | jogador 2 e detalhes secundários |
| `--st-surface` | cartões e agrupamentos |
| `--st-border` | bordas de cartões e separadores |
| `--st-danger` | estados de erro |
| `--st-google-fill`, `--st-google-hover`, `--st-google-stroke`, `--st-google-text` | só o botão "Entrar com Google" das páginas de acesso, no tema claro das diretrizes de marca do Google |
| `--st-border-strong` | borda de botão secundário e peças da ilustração |
| `--st-gold-soft` | hover da ação principal |
| `--st-veil`, `--st-veil-strong` | véus translúcidos sobre o fundo (botão secundário, teclas do celular) |
| `--st-glow-violet`, `--st-glow-teal` | brilhos radiais do fundo da página |
| `--st-panel-violet`, `--st-panel-teal` | gradiente do painel de chamada final |
| `--st-shadow`, `--st-shadow-sm` | sombras de cartão e de peça |
| `--st-night`, `--st-ridge`, `--st-horizon`, `--st-moon` | planos da paisagem noturna da landing, do primeiro plano à lua |
| `--st-amethyst`, `--st-jade`, `--st-coral`, `--st-amber` | faces das peças em SVG; luz e sombra resultam da sobreposição de `--st-paper` e `--st-ink` |

Tipografia: `system-ui` com fallback de sistema. Não usar fontes remotas. Títulos usam peso 800; corpo usa peso 400-600. Espaçamento segue a escala `--st-space-1` ... `--st-space-8`. Raios usam `--st-radius-sm`, `--st-radius-md` e `--st-radius-full`.

## Componentes

- `button` e links de ação: altura mínima de 48 px para toque; estados `hover`, `focus-visible`, `active` e `disabled` explícitos.
- `card`: superfície `--st-surface`, borda `--st-border`, raio `--st-radius-md` e sombra discreta.
- `step`: número visível + título curto + explicação; não depender apenas de cor para indicar ordem.
- `status`: texto acompanha cor; a informação nunca é somente cromática.

## Layout e movimento

- Mobile-first, conteúdo com largura máxima de 72 rem e margens fluidas.
- A landing funciona sem JavaScript e não carrega recursos de terceiros.
- Todo CTA deve levar a uma rota existente (`/arena/` ou `/play/`). Não criar botões decorativos.
- Respeitar `prefers-reduced-motion: reduce`; não usar autoplay de áudio nem scroll com sequestro.
- Foco visível com contorno de pelo menos 3 px e contraste de 3:1.
- Alvos de toque de no mínimo 44 × 44 px (48 px quando possível).
- Imagens decorativas usam `alt=""`; imagens informativas recebem texto alternativo.

## Acessibilidade

- Uma `<main>` e um `<h1>` por página; hierarquia de títulos sem saltos.
- Zoom do navegador nunca é bloqueado.
- Contraste mínimo: 4.5:1 para texto normal, 3:1 para texto grande e controles.
- Navegação por teclado deve alcançar todos os controles em ordem lógica.
- `aria-live` apenas para mudanças relevantes; não anunciar placar a cada quadro.
- O efeito de jogo que reduz contraste no controle não pode reduzir a legibilidade dos comandos abaixo de AA; deve oferecer alternativa ou manter os textos de ação em contraste pleno.

## Verificação

- Mudanças de layout: build, teste de conteúdo/rotas e captura em 390 × 844 e 1440 × 900.
- Mudanças de interação: teste por teclado, toque e `prefers-reduced-motion`.
- Qualquer valor novo de cor deve ser tokenizado e documentado antes de uso.
