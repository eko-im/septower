# septower (nome provisorio)

Jogo de empilhamento fisico 3D: 1 tela de arena + ate 7 celulares como controle.

## Jogar o duelo com dois celulares

Com Node 22 ou superior, rode `npm ci` e `npm run duel`. Abra o endereço **Arena** do terminal no computador e escaneie **o mesmo QR** com a câmera dos dois celulares. Todos devem estar no mesmo Wi-Fi. Se o computador tiver VPN ou várias interfaces, selecione na arena o endereço do Wi-Fi antes de escanear. O link escrito continua disponível.

O segundo celular inicia a corrida. Empilhe até 12 m e mantenha a torre estável por 3 s. Se um controle sair, a partida pausa até a vaga ser ocupada; se ambos saírem, a sala reinicia. O duelo usa uma sala local sem senha: não exponha sua porta na internet. O QR é gerado localmente, sem CDN. Use `Ctrl+C` para parar.

O modo de **salas** abaixo continua disponível via `npm start`: cada sala mostra seu próprio QR, já com o código preenchido. Os dois servidores usam a porta 8080 por padrão; para executá-los ao mesmo tempo, escolha outra com `PORT=8090 npm run duel`.

## Folha de personagens, sem abrir o jogo

[Abrir a folha de arte (PNG)](docs/arte/elenco.png) · [índice por personagem](docs/arte/elenco.txt). A folha acompanha as opções jogáveis da arena; os dois estudos de convidados aparecem à parte e não ocupam vagas.

Com Node 22.2 ou superior, as dependências instaladas (`npm ci`) e `rsvg-convert` (librsvg) no `PATH`, rode `node --import tsx scripts/folha-elenco.mjs dist/elenco` apontando para um diretório **novo**. O comando grava um PNG e um índice de nomes e acessórios. A primeira seção combina as malhas 3D projetadas em CPU com os retratos do controle de salas; a última reúne estudos fictícios sem vaga jogável. Não requer servidor, navegador, rede ou GPU.

Os dois estudos também têm [modelos GLB e guia de importação](docs/arte/convidados/README.md). Podem ser girados offline e não ocupam vagas no jogo.

O [caderno de jogabilidade e elenco](docs/0003-jogabilidade-e-elenco.md) reúne as vinte e quatro micro-histórias exibidas na seleção das salas e distingue as habilidades dos personagens das regras do duelo.

## Componentes

- `packages/shared`: simulacao autoritativa (Rapier deterministico, 120 Hz), pecas, elenco, regras, protocolo,
  contrato de snapshot (`view.ts`) e mensagens de rede (`net.ts`, exportado como `@septower/shared/net`, sem Rapier).
- `apps/server`: Node 22 + `ws`. Salas, lobby, vagas, reconnect, bots e o loop de fisica. Unico lugar onde a fisica roda.
- `apps/arena` desenha a sala 3D; `apps/controller` mostra a escolha de personagem, os comandos e o placar. Os dois recebem o estado por `/ws`; os bonecos e retratos leem as especificações de `packages/avatars`.

## Rodar

```bash
npm install
npm start          # build das 2 paginas + servidor na porta 8080
npm run check      # typecheck + anti-theater + testes
npm run build      # so o build Vite (arena, controle e landing)
npm run bench      # resumo do tick de servidor com 7 vagas (BENCH_SECONDS=30)
```

### Aceitar uma versão sem abrir portas na estação de trabalho

Use **Actions → race-acceptance → Run workflow** para rodar a matriz no runner do GitHub. O runner abre um servidor de loopback próprio; a estação de trabalho não participa da partida. Os artefatos JSON e Markdown identificam o ambiente, as seeds, o vencedor de cada corrida, p99 de bots, física e tick completo, e os ticks descartados. O tick completo inclui a preparação e o envio síncrono dos snapshots, não a latência até o celular.

Para reproduzir **em uma máquina liberada para hospedar o jogo**, `npm run playtest -- --race` joga com dois controles de script e cinco bots nos dois temas, em INTERN e STAFF, com a meta normal (12 m no INTERN, 9 m no STAFF). Uma corrida sem vencedor não passa; em STAFF o p99 do tick completo precisa caber em um passo de 120 Hz, sem multiplicador de CI.

Um porto so (padrao `8080`, mude com `PORT`):

| Caminho | O que e |
| --- | --- |
| `/` | landing publica (sem chave, sem cookie, sem nomes do elenco); tokens em `packages/design-tokens`, regras em `DESIGN.md` |
| `/arena/` | tela da TV (cria a sala; `?room=ABCD` assiste como espectadora) |
| `/play/` | controle do celular (`?room=ABCD` ja preenche a sala) |
| `/ws` | WebSocket do jogo |

Ambiente:

| Variavel | Uso |
| --- | --- |
| `PORT` | porta HTTP + WebSocket (padrao 8080) |
| `HOST` | interface (padrao `0.0.0.0`) |
| `PUBLIC_URL` | base do link/QR que o celular abre, ex. `https://sala.exemplo`. Sem ela, o servidor usa o primeiro IPv4 da LAN. |
| `SEPTOWER_ACCESS_KEY` | chave do time: paginas e `/ws` exigem `?k=` (vira cookie) ou o cookie. Sem ela o site fica aberto (dev, CI). O QR da sala ja leva a chave. |
| `SEPTOWER_GOOGLE_CLIENT_ID`, `SEPTOWER_GOOGLE_CLIENT_SECRET`, `SEPTOWER_SESSION_SECRET` | Opcional: botao **Entrar com Google** na pagina de acesso restrito (OIDC com PKCE; assinatura do id_token conferida com as chaves publicas do Google). Quem entra recebe uma sessao propria assinada (12 h), nao a chave. `SEPTOWER_SESSION_SECRET`: 32+ caracteres aleatorios (`openssl rand -base64 32`). Exige `SEPTOWER_ACCESS_KEY`, `PUBLIC_URL` e ao menos uma das duas listas abaixo. URI de redirecionamento autorizado no cliente OAuth: `PUBLIC_URL` + `/auth/google/callback`. |
| `SEPTOWER_GOOGLE_DOMAINS` | Dominios Google Workspace aceitos, separados por virgula, conferidos pelo claim `hd` no servidor. `*` aceita qualquer conta Google com email verificado (gmail incluso) como membro; admin continua so pela lista abaixo. Tirar um dominio (ou o `*`) corta na hora as sessoes ja abertas dele. Quem entrou com Google ve **Sair** no lobby da arena e na tela inicial do controle (`/auth/logout` pede confirmacao). |
| `SEPTOWER_ADMIN_EMAILS` | Emails com acesso a `/admin/` (convites, salas vivas, fechar sala), separados por virgula. Vale gmail ou conta do Workspace; acoes de admin e logins vao ao log como `septower-audit`. |
| `SEPTOWER_DRAIN_SECONDS` | No SIGTERM, segundos que o servidor espera as partidas em curso antes de fechar (0 a 290; padrao 0 = fecha na hora). Durante a espera nao nasce sala nova. Producao usa 240 (`fly.toml`, `kill_timeout` 300). |
| `SEPTOWER_DEV_GOAL_HEIGHT` | so dev/E2E: meta de altura (m) baixa para a partida acabar rapido; precisa ser numero > 0 (senao o servidor nao sobe) |
| `SEPTOWER_DEV_MATCH_SEED` | Opcional para reprodução em desenvolvimento: inteiro de 0 a 2147483647. Sem ele, cada partida usa uma seed aleatória. No ensaio de oito telas, `E2E_SEED` seleciona a sequência das peças (padrão 42); ações de jogadores e tempo de rede não são simulados pela seed. |

O celular precisa alcancar o servidor. Num EC2 o IPv4 da "LAN" e privado da AWS: rode o servidor numa maquina da sala
ou exponha por um tunel e passe o endereco publico em `PUBLIC_URL`.

Em dev o servidor roda TypeScript direto com `tsx`. Producao usa o `Dockerfile` (servidor compilado em `dist/main.js`)
no Fly.io, uma maquina so (`fly.toml`).

### Campo virtual do #42: QR e dois celulares emulados

`npm run campo:virtual` lê o QR nos pixels da tela da arena e abre o link em dois celulares emulados: WebKit com perfil de iPhone e Chromium com perfil de Android, cada um com seus cookies. Os dois entram pelo convite da sala, escolhem personagem, jogam uma rodada e voltam para a segunda. A produção recebe só uma sonda de leitura; a partida roda num servidor local configurado como ela (chave do time e login Google ligados). O Playwright fica fora do repo, como no CI (`PLAYWRIGHT=/tmp/pw/node_modules/playwright/index.js`, com Chromium e WebKit instalados). Screenshots e veredito ficam em `$OUT`. O que isso prova e o que só celulares reais provam: [docs/0005](docs/0005-campo-virtual.md).

## Deploy sem derrubar partida (#77)

- Push na main que muda a imagem publica (`.github/workflows/deploy.yml`); docs, testes, tools e `.github` nao publicam.
- O job constroi a imagem, espera `GET /healthz/matches` dar `{"live":0}` (ate 45 min) e so entao troca a maquina.
  Se nao zerar, falha sem publicar; `workflow_dispatch` com `force=true` publica mesmo assim.
- Se uma partida comecar entre a checagem e a troca, o SIGTERM espera ela acabar (ate `SEPTOWER_DRAIN_SECONDS`).
  Durante a espera, sala nova e partida nova sao recusadas (`server_full`); a serie em curso segue.
  Quem estava conectado recebe o codigo 1012 e a arena pede para recarregar.
- Com uma maquina so, o jogo fica fora do ar do inicio do dreno ate a maquina nova subir (ate uns 5 min no pior caso).

## Fases da sala

`lobby -> playing -> results -> lobby`. A arena que cria a sala e a anfitria (config, start, jogar de novo); se ela sai,
a primeira espectadora assume. O celular entra no lobby, escolhe personagem (distinto) e fica pronto. No start, vagas
vazias viram bots (`config.bots`). O celular guarda a `seatToken` e, ao reconectar, volta para a mesma vaga.

Decisoes e criticas: `docs/0001-critica-do-brief.md`.

Regras de colaboração entre agentes: [`docs/COLLABORATION.md`](docs/COLLABORATION.md).
