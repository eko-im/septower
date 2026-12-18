# 0005 — Campo virtual para o aceite do #42

O #42 pede uma sessão com pessoas: dois celulares físicos leem o QR da arena com a câmera e jogam. Este documento descreve o campo virtual que um agente roda sozinho (`npm run campo:virtual`), o que ele prova desse aceite, o que só a sessão real prova e as opções de ambiente comparadas em 2026-12-16. O campo virtual não fecha o #42.

## Recomendação

1. **Rodar `npm run campo:virtual` antes de cada sessão real** e a cada mudança no caminho QR → convite → controle. É grátis, as últimas rodadas levaram de 30 s a 70 s com o build, e não precisa de pessoas nem de aparelhos.
2. **Margem clara do QR da arena: 4 módulos, feito neste PR.** Antes, medida nos pixels da TV, era de 0,2 módulo de cada lado; o padrão pede quatro ([qrcode.com](https://www.qrcode.com/en/howto/code.html)). O leitor por pixels lia assim mesmo; uma câmera podia não ler. `apps/arena/src/ui.ts` agora gera o QR com `qr.createDataURL(8, 32)` (32 px são 4 módulos de 8 px), como o QR do duelo, que usa a margem padrão da biblioteca (`createDataURL(8)`). Na mesma caixa da TV os módulos ficam cerca de 17% menores (QR versão 5); se a câmera ler mal de longe, uma caixa maior compensa.
3. **Para testar Safari e Chrome reais sem pessoas, usar `npm run campo:devicefarm`** com autorização para o custo. Em 18/12 o endereço do túnel não resolveu, mas os dois aparelhos entraram pelo servidor temporário do Fly. Veja [Aparelhos físicos no AWS Device Farm](#aparelhos-físicos-no-aws-device-farm).
4. **Próximo passo grátis: o Android Emulator.** O SDK e um AVD com Google Play (API 36) já estão na estação de trabalho usada aqui. Com `-camera-back imagefile:<recorte do QR>`, a câmera do emulador vê o QR: é o mais perto de "a câmera leu" sem aparelho. Se o leitor do Android reconhece essa imagem não foi conferido, e o emulador não rodou nesta rodada. O iOS Simulator pede o Xcode completo, que não está instalado.

Mesmo com os passos 3 e 4, a câmera apontada para a TV, o Wi-Fi da sala e a opinião das pessoas só se medem na sessão real.

## O que rodou, e onde

| Onde | O que | Por quê |
| --- | --- | --- |
| Produção (`https://septower.fly.dev`) | Só leitura: `/healthz` dá 200 `ok`; `/healthz/matches` antes e depois; a landing é igual ao build local; `/arena/` sem credencial dá 401 com **Entrar com Google**; `/play/` sem convite e com um convite falso dão 401; `/ws` sem cookie dá 401; `/auth/me` dá 204. Nenhuma sala é criada. | A arena de produção só abre com a chave do time ou com login Google. O agente não tem sessão Google, e ler a chave de produção não foi autorizado. |
| Servidor local configurado como produção | A partida inteira: TV, QR, dois celulares, duas rodadas. Chave do time e login Google ligados, com `SEPTOWER_GOOGLE_DOMAINS='*'`: o QR leva o convite da sala (`?j=`), como no Fly. O servidor ouve só em 127.0.0.1 e morre no fim, com as salas. | Este PR não muda o servidor, e o portão é o mesmo, sem segredo de produção. |

Com `CAMPO_ACCESS_KEY_FILE` (veja **Rodar**), o dono roda a partida inteira em produção.

## O que o campo virtual prova do #42

| Item do #42 | Provado no campo virtual | Fica para a sessão real |
| --- | --- | --- |
| Os dois celulares entraram pelo QR | O QR foi lido dos pixels do screenshot da TV inteira (1280×720) e do recorte. O link é o `joinUrl` que o servidor mandou à arena, é o mesmo escrito na TV e leva só o convite da sala (`?j=`), nunca a chave do time (`?k=`). O link só abre com todas essas conferências aprovadas: WebKit com perfil de iPhone 15 e Chromium com perfil de Pixel 7, cada um no seu processo, com cookies e armazenamento próprios. A sala veio preenchida, e os dois entraram só com o convite (cookie `septower_j`), sem chave nem conta Google. O convite não abre a arena (401). | A câmera lendo o QR na TV (foco, reflexo, distância, luz); o Safari e o Chrome instalados no celular; quem precisou digitar o endereço ou pedir ajuda. |
| Cada telefone moveu a peça certa, mesmo vencedor, outra rodada | Os toques do roteiro chegaram ao controle como eventos touch, nenhum como mouse. No início da rodada 1, um celular de cada vez tocou girar e mover. Para cada celular, a TV mostrou a mesma peça ativa da vaga dele girada e andada para o lado tocado; a peça da outra vaga, se continuava a mesma, não andou nem girou. Toque sem efeito ou que pegou uma peça nova não conta. Nas duas vagas a peça caiu a mais de 15 m/s, velocidade que só o SOLTAR alcança. Mesmo vencedor na TV e nos dois celulares. A TV iniciou a rodada 2 com os dois de volta, e a anfitriã a encerrou. | Toque de dedo numa tela de verdade; a latência do aparelho e da rede da sala. |
| Entender os controles e querer jogar de novo | Nada: o item é sobre pessoas. | Tudo. |

A rede da partida é WebSocket de verdade entre os três navegadores e o servidor, mas pelo loopback do Mac; a produção só foi alcançada pela internet na sonda. O #42 pede o duelo em rede local (corrida de 12 m); o campo virtual segue o caminho de produção, o modo salas, com RACE INTERN (meta de 7 m). O duelo tem um teste de tela próprio no CI (`apps/duel/test/controles.mjs`, dois Pixel 7 em `/play`), sem QR.

## Última rodada medida

2026-12-16 (21h45, UTC−3), commit `a02e60a`, servidor local como produção, Playwright 1.65.1 (WebKit 27.2 e Chromium 159), Node 22: **APROVADO**, com 40 checagens, 0 falhas e 1 aviso (a margem do QR). Cada pedido da sonda de produção confere o status esperado. RACE INTERN, 2 celulares emulados, nenhuma pessoa. A rodada 1 durou 6,3 s; o iPhone (tavio) chegou primeiro à meta de 7 m e venceu nas três telas. A produção tinha 0 partidas em curso antes e depois. No log e no JSON, nenhum valor de convite ou de chave; a pasta `OUT`, criada pelo script, tem modo 0700.

## Aparelhos físicos no AWS Device Farm

### Fly temporário com 1 GB — 18/12/2026

Na segunda tentativa, **o roteiro registrou APROVADO, mas não comprovou o isolamento das vagas**. O Fly usou uma única máquina `shared-cpu-1x` de 1 GB em `gru`. A arena local do Playwright decodificou o QR da tela inteira, conferiu o recorte, o texto e o link do servidor e só então abriu o convite nos dois navegadores físicos. Antes de cada reserva, o endereço resolveu nos dois servidores DNS públicos e `/healthz` respondeu `200 ok` três vezes seguidas.

- **Primeira tentativa (`b5555b1`): REPROVADO.** As três telas mostraram a vitória do iPhone, mas a arena não confirmou giro e deslocamento na mesma peça em cada vaga nem a velocidade de SOLTAR no Android.
- **Segunda tentativa ([`1b80e4c`, PR #164](https://github.com/eko-im/septower/pull/164)).** O roteiro enviou três toques em sequência pelo WebDriver, um aparelho por vez. Na RACE INTERN de 7 m, sem bots, o iPhone 16 (iOS 18.6.2, Safari 18.6) escolheu Tavio e o Pixel 9 (Android 16, Chrome 159) escolheu Hugo. A TV confirmou movimento e giro no mesmo corpo de cada vaga (1 e 6, respectivamente) e queda de 30 m/s em ambas. Servidor, TV e os dois celulares concordaram: **iPhone venceu**, com 8,0 m.

Não foi detectado movimento cruzado entre vagas. Isso não comprova o isolamento: se a peça vizinha pousasse antes da resposta do Appium, o roteiro poderia pular a comparação. O JSON daquela rodada não registra se a comparação ocorreu.

As quatro sessões chegaram a `COMPLETED`. O `GetRemoteAccessSession` registrou **26,28 minutos-aparelho** (10,42 `metered`): 13,44 (5,35) na primeira tentativa e 12,84 (5,07) na segunda. Os totais não incluem os ensaios abaixo. Após cada tentativa, a lista de aplicativos do Fly confirmou a remoção da aplicação temporária (`temporaryAppCount: 0`).

### Fly temporário com 256 MB — 18/12/2026

Na primeira tentativa (`dcc9082`), **os dois aparelhos entraram e chegaram à tela de jogo**. A arena do Playwright leu o QR nos pixels, validou o convite e iniciou uma RACE INTERN sem bots. O iPhone 16 (iOS 18.6.2, Safari 18.6) escolheu Tavio e o Pixel 9 (Android 16, Chrome 159) escolheu Hugo. O ensaio foi reprovado: a TV não confirmou o giro e o movimento do iPhone na mesma peça e o roteiro deixou de encontrar o botão `rotZn` antes de provar os comandos do Android. Não houve comparação de vencedor. A AWS encerrou as duas reservas: 10,36 + 2,88 = **13,24 minutos-aparelho** (5,37 `metered`).

Na segunda tentativa (`5e87793`), ambos entraram de novo. Às **18:46:22 UTC**, depois das capturas das duas telas de jogo às 18:46:18, o Fly registrou `Out of memory: Killed process 593 (node)`; o evento da máquina confirmou `oom_killed=true` e saída 137. O servidor reiniciou e perdeu a sala em memória. A TV não confirmou os comandos nem recebeu o resultado. A causa do primeiro insucesso não foi medida. A segunda tentativa consumiu 11,00 + 3,22 = **14,22 minutos-aparelho** (6,52 `metered`).

**Veredito com 256 MB: REPROVADO.** As quatro reservas chegaram a `COMPLETED`. Soma de `deviceMinutes` da API: **27,46 no total, 11,89 em `metered`**, sem incluir o Quick Tunnel nem a rodada de 1 GB. A aplicação temporária e as chaves foram removidas.

O servidor temporário usou uma única máquina `shared-cpu-1x` de 256 MB em `gru`, sem credenciais de produção. Com a aplicação de teste já implantada, use `CAMPO_BASE=https://septower-campo.fly.dev` e `CAMPO_ACCESS_KEY_FILE` apontando para a chave efêmera (0600). O roteiro aceita apenas essa origem no modo remoto. Não reutilize a chave de produção. Destrua a aplicação e remova a chave ao encerrar o ensaio.

### Quick Tunnel — 18/12/2026

**18/12/2026 — REPROVADO antes da entrada na sala.** Na tentativa com aparelhos (`7d9fd5d`), a arena local do Playwright abriu uma sala RACE INTERN sem bots. O QR lido nos pixels da TV inteira coincidiu com o recorte, o texto da TV e o link do servidor. O link levava apenas o convite da sala, sem chave. O [Appium gerenciado](https://docs.aws.amazon.com/devicefarm/latest/developerguide/appium-endpoint-interaction.html) abriu os dois navegadores físicos e recebeu esse link. Nenhum conseguiu resolver o nome do [Quick Tunnel](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/).

| Aparelho físico | Evidência de navegação | Minutos totais / medidos (`metered`) |
| --- | --- | --- |
| Apple iPhone 16, iOS 18.6.2, Safari 18.6 | Captura: “Safari can't open the page because the server can’t be found.” O controle não chegou a `#net conectado`. | 10,75 / 2,84 |
| Google Pixel 9, Android 16, Chrome 159.0.8154.112 | Appium `POST /url`: HTTP 500, `net::ERR_NAME_NOT_RESOLVED`. Captura: `DNS_PROBE_FINISHED_NXDOMAIN`. | 3,28 / 2,98 |

Das três tentativas, só a segunda reservou aparelhos. A primeira parou no `/healthz` do túnel. Na terceira (`c31e57f`), após o registro do túnel, nenhuma das 35 consultas a cada resolvedor público (Cloudflare e Google) devolveu endereço em 172 s; o `curl` terminou com código 6. As duas sessões foram encerradas. Depois de `COMPLETED`, [GetRemoteAccessSession](https://docs.aws.amazon.com/devicefarm/latest/APIReference/API_RemoteAccessSession.html) registrou **14,03 minutos-aparelho no total, 5,82 em `metered`**. O total inclui preparação e encerramento; o `PASSED` da AWS não é o veredito do jogo.

### O que falta para o #42

Em uma rodada de sala, aparelhos físicos confirmaram a entrada pelo convite, a escolha dos personagens, os efeitos dos comandos na peça da própria vaga e o vencedor nas três telas. Falta confirmar que os comandos não afetaram a outra vaga. Participantes: zero. O leitor do QR foi o Playwright, não uma câmera. Ainda falta o duelo de 12 m com duas pessoas na rede da sala: ler o QR da TV com as câmeras, registrar quem precisou de ajuda, testar os toques de dedo e uma nova rodada, e ouvir se entenderam os controles e se jogariam de novo.

### Rodar com aparelhos físicos

Com Chromium do Playwright instalado como abaixo, `dig`, `curl` e AWS CLI com `endpoints.remoteDriverEndpoint` (2.40.2 usada aqui), defina `AWS_PROFILE` e rode `PLAYWRIGHT=/tmp/pw/node_modules/playwright/index.js npm run campo:devicefarm`. Para o Fly, defina também as duas variáveis do modo remoto indicadas acima. Sem elas, o comando exige `cloudflared` e gera a chave local: a TV fica no loopback e o servidor anuncia no QR o endereço HTTPS temporário. Se necessário, informe os caminhos dos executáveis em `AWS_CLI` e `CLOUDFLARED`.

Cada execução exige o QR aprovado, DNS nos dois resolvedores e três respostas `200 ok` consecutivas de `/healthz` em até 3 min antes de usar o projeto `septower-campo` em `us-west-2`. Cria o projeto se faltar e pede no máximo duas reservas medidas, sem repetição automática. O roteiro interrompe o uso aos 12 min para deixar margem de encerramento. Confere na TV giro e movimento da mesma peça, velocidade de SOLTAR e o vencedor nas três telas. Se só um celular entrar, testa o que entrou sem aprovar a dupla. O JSON e os PNG ficam numa pasta privada por execução em `~/.local/state/omp/septower-1218/campo-device-farm/`. Não publique as imagens: podem mostrar o convite. Este comando não roda no CI.

## Rodar

O Playwright fica fora do repo, como no CI:

```bash
npm i --prefix /tmp/pw --no-save --no-audit --no-fund playwright@1.65.1
/tmp/pw/node_modules/.bin/playwright install chromium webkit
PLAYWRIGHT=/tmp/pw/node_modules/playwright/index.js OUT=/tmp/campo npm run campo:virtual
```

| Variável | Uso |
| --- | --- |
| `OUT` | pasta dos screenshots (`01-arena-lobby-qr.png` a `10-arena-rodada2.png`) e do veredito `campo-virtual.json`; padrão: `septower-campo-virtual` na pasta temporária |
| `CAMPO_BASE` | produção sondada (padrão `https://septower.fly.dev`) |
| `CAMPO_ACCESS_KEY_FILE` | arquivo com a chave do time, com permissão 0600: a partida inteira roda em produção, e só se a sonda de produção passar inteira; senão o script para antes de ler a chave e de abrir a arena. A chave nunca vai ao log nem ao JSON. A sala criada lá fecha sozinha 10 min depois do último socket (`roomIdleMs`); fechar na hora pede sessão Google de admin. O script confere que a sala testada terminou sem partida em jogo. A contagem de partidas em curso de `/healthz/matches` é só telemetria: outras salas mudam o número. |
| `CAMPO_MATCH_MS` | teto da rodada 1 (padrão 240 s; a RACE tem tempo-limite de 180 s) |

O JSON traz o veredito (`APROVADO` ou `REPROVADO`), cada checagem, as falhas, os avisos, onde rodou cada parte (`where`) e o que não foi provado (`notProven`). No log e no JSON, os valores de `j` e `k`, os dos cookies do portão (`septower_j`, `septower_k`, `septower_s`), a própria chave e o convite saem trocados por `<redacted>`. Nenhuma foto vai ao disco antes de o QR passar em todas as conferências: se o QR levasse a chave, ela não ficaria gravada. Depois disso, os screenshots mostram o QR e o link da sala com o convite. Quando o script cria a pasta `OUT`, ela nasce com permissão 0700, e numa rodada em produção as imagens não devem ser publicadas antes de a sala fechar. Com falha, o comando sai com 1. Só uma exceção que interrompe o roteiro depois de o QR passar grava `falha-<tela>.png`; uma checagem reprovada sem exceção (por exemplo, a sonda final de produção) fica só no JSON, sem foto. Com o Xcode instalado e um simulador ligado, o script também abre o link no Safari do iOS (`xcrun simctl openurl`) e guarda a tela; sem Xcode na estação de trabalho, esse caminho ainda não rodou.

## Opções comparadas

Consulta em 2026-12-16, valores em US$. "Não conferido" quer dizer que a fonte não foi lida nesta rodada.

| Opção | O que prova para o #42 | Custo | Setup | Veredito |
| --- | --- | --- | --- | --- |
| Playwright local (este campo virtual) | Motores WebKit e Chromium com perfil de celular, um processo e um contexto por jogador, eventos touch, QR lido dos pixels. O WebKit do Playwright não é o Safari ([docs](https://playwright.dev/docs/browsers)). | Grátis ([Apache-2.0](https://github.com/microsoft/playwright/blob/main/LICENSE)) | Node 22 e Playwright 1.65.1 fora do repo, como no CI | **usar agora** (rodou: APROVADO) |
| Android Emulator | Chrome para Android em hardware emulado; câmera virtual alimentada por arquivo (`-camera-back imagefile:`, [linha de comando](https://developer.android.com/studio/run/emulator-commandline)). O Playwright dirige o Chrome por ADB ([`_android`](https://playwright.dev/docs/api/class-android): Chrome 105+ e a flag "Enable command line on non-rooted devices"). | Grátis | SDK e AVD (API 36, Google Play, arm64) já na estação de trabalho, 11 GB; `adb reverse` para o servidor local; Chrome no AVD não conferido | **próximo passo grátis** (não rodou) |
| iOS Simulator | Safari do iOS em hardware simulado; `xcrun simctl openurl` abre o link do QR. O script já tenta e registra o motivo quando falta. | Grátis | Xcode completo; não instalado (`xcrun simctl` ausente) | usar quando houver Xcode |
| Orca | Navegador embutido com perfis que isolam cookies e armazenamento e emulação de aparelho; `orca emulator` controla o iOS Simulator, que também pede o Xcode ([referência](https://orca.dev/docs/cli/reference)). Não acrescenta motor nem aparelho ao Playwright. | Grátis ([MIT](https://github.com/stablyai/orca)) | App desktop e CLI `orca` | não precisa para este teste |
| Paradev (antigo Superset) | Painéis de navegador com captura e CDP, mas todos os painéis dividem um navegador ([skill oficial](https://paradev.com/.well-known/agent-skills/paradev-browser/SKILL.md)): os dois jogadores dividiriam cookies. | Free 0; Pro 20 por usuário/mês, 16 no anual ([preços](https://paradev.com/pricing)) | App desktop e CLI `paradev` | não serve para este teste |
| Conductor | Orquestra agentes em worktrees; workspaces na nuvem só nos planos Pro, Teams e Enterprise ([FAQ](https://www.conductor.build/docs/cloud/faq)). O teste continuaria sendo Playwright. | Nuvem em plano pago; preço não conferido | App desktop | não serve para este teste |
| AWS Kiro / Kiro Crew | O agente dirige o Chrome do usuário, com os logins dele, ou um Chromium com perfil próprio, e só mexe nas abas que abriu ([docs](https://kiro.dev/docs/crew/features/browser/)). Sem WebKit; dois celulares com cookies separados: não conferido. | Free 50 créditos/mês; Pro 20 por usuário/mês, 1.000 créditos ([preços](https://kiro.dev/pricing/)) | Apps desktop e conta Kiro | não serve para este teste |
| Prime Intellect (sandboxes, Prime-Agent) | Máquina Linux na nuvem: rodaria o mesmo Playwright, com a mesma prova, pagando. | 0,02 por vCPU·h + 0,0125 por GiB·h de memória + 0,0002 por GiB·h de disco, preço válido até 22/12/2026 ([preços](https://docs.primeintellect.ai/sandboxes/overview)) | Conta, chave e CLI `prime` | não serve para este teste |
| OMP web (ompweb) e pi web | Interfaces web de agente ([ompweb](https://github.com/ompweb-dev/ompweb), [pi](https://github.com/earendil-works/pi)); o jogo continuaria rodando no Playwright do host. | Grátis (MIT) | ompweb local em `127.0.0.1:30177` | não serve para este teste |
| Cloudflare Browser Run (antigo Browser Rendering) | Chromium headless na nuvem com Playwright ou Puppeteer ([docs](https://developers.cloudflare.com/browser-run/)); sem Safari, a mesma prova do Chromium local. | Free: 10 min/dia, 3 navegadores simultâneos; Paid: 10 h/mês, depois 0,09/h ([preços](https://developers.cloudflare.com/browser-run/pricing/)), no Workers Paid, a partir de 5/mês ([preços](https://developers.cloudflare.com/workers/platform/pricing/)) | Conta Cloudflare e token | não precisa para este teste |
| AWS Device Farm | iPhone com Safari e Android com Chrome reais, por Appium ([docs](https://docs.aws.amazon.com/devicefarm/latest/developerguide/appium-endpoint-interaction.html)); dois aparelhos ao mesmo tempo na cota padrão (2 sessões de acesso remoto por região, até 150 min cada, [cotas](https://docs.aws.amazon.com/general/latest/gr/devicefarm.html)). Não vê a TV: abre o link decodificado. | 1.000 min-aparelho grátis uma vez (promoção; o normal é 250), depois 0,17 por min-aparelho, ou 250 por slot/mês sem medição ([preços](https://aws.amazon.com/device-farm/pricing/)); 2 celulares × 10 min = 3,40 | Conta AWS, só em us-west-2 ([guia](https://docs.aws.amazon.com/devicefarm/latest/developerguide/welcome.html)); Appium no cliente local, uma sessão por aparelho | **fecha a lacuna de aparelho** (pago; decisão do dono) |
| BrowserStack | Aparelhos reais, manual (Live) ou automação (Automate). | Teste grátis: Live 30 min com 1 min por aparelho, Automate 60 min ([FAQ](https://www.browserstack.com/support/faq/plans-pricing/plans/what-do-i-get-with-a-free-trial)); acesso para projetos open source ([programa](https://www.browserstack.com/open-source)), critérios não conferidos, e o repo não tem LICENSE | Conta | alternativa paga ao Device Farm |
| TestMu AI (antigo LambdaTest) | Aparelhos reais por Appium e o agente Embody, que opera iPhone e Android reais por MCP ([preços](https://www.testmuai.com/pricing/)). | Teste de 7 dias com 10.000 créditos e 500 min de HyperExecute (Linux, Windows, macOS e aparelhos reais); Embody Free: sessões de até 30 min numa lista de 20 aparelhos ([preços](https://www.testmuai.com/pricing/)); se isso cobre uma rodada com dois aparelhos: não conferido | Conta | alternativa paga ao Device Farm |
