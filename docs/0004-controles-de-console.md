# Controles de PlayStation e Xbox: plano

**Decisão proposta:** fechar primeiro o controle pareado ao celular (cenário a). Depois, levar os controles ligados ao computador da arena como **vagas locais**: a arena anfitriã lê cada controle e abre, para cada um, um WebSocket que usa o protocolo atual de celular (`join`, `pick`, `ready`, `cmd`, `resume`). O servidor não muda na P1. Este documento é plano, não código. O que não tem fonte primária nem medição nesta rodada aparece como `nm`.

## Estado atual (medido no código)

| O que existe | Onde |
|---|---|
| Só o controle (`/play/`) lê gamepad. Arena, servidor, `packages` e duelo não têm nenhuma ocorrência de `gamepad`. | `apps/controller/src/main.ts:377-399`; busca `rg -i gamepad apps/arena apps/server apps/duel packages` = 0 |
| Mapa fixo do layout `standard`: 0 queda dura, 1/2 giro Z ±, 3 guardar 0, 4/5 giro Y ∓/±, 6 guardar 1, 7 queda suave, 10/11 giro X ∓/±, 12-15 cruz direcional. Botões 8, 9, 16 e 17 sem uso. | `apps/controller/src/input.ts:79-84` |
| Analógico esquerdo (eixos 0 e 1) com zona morta fixa de 0,5; o direito é ignorado. | `input.ts:85-97` |
| O código lê `pressed`, não `value`: o limiar dos gatilhos é o do navegador. `mapping` não é conferido: um controle com `mapping === ""` recebe o mapa `standard` mesmo assim. | `main.ts:387` |
| Leitura por `requestAnimationFrame`, só enquanto há controle; começa no `gamepadconnected`. Ao desconectar, solta o que estava apertado. | `main.ts:380-399` |
| Toque, teclado e controle passam pela mesma `Edges`, que envia na borda (apertou/soltou). Só a repetição de direção segurada tem teto de 20 msg/s; bordas não têm teto (alternar a queda suave 11 vezes por segundo gera 22 mensagens). | `input.ts:13-24`, `input.ts:110-138` |
| Todo controle no mesmo celular vira fonte `pad:<index>` da **mesma** vaga. | `main.ts:389-390` |
| O controle só age na tela de jogo. Escolha de personagem e pronto não têm botão de controle. Magia funciona por toque (luz, sombra, cancelar e alvos) e por teclado (M, N, 1-7); falta só o controle. | `main.ts:274-281`, `main.ts:337-345`, `main.ts:347-358` |
| Aba escondida ou sem foco solta tudo. | `main.ts:370-374` |
| Vibração só do celular (`navigator.vibrate`, 20 ms na queda dura); nada no controle. | `main.ts:31-34`, `main.ts:280` |
| Testes: mapa de botões e zona morta; 2 s segurando esquerda por toque, teclado e controle. Não há teste de `pollPads`, `mapping`, `id` nem vibração. | `apps/controller/test/input.test.ts:43-48`, `:54-92` |
| Servidor: balde de 60 mensagens e 40/s **por conexão**; 64 sockets por IP; uma conexão ocupa uma vaga; 7 vagas. | `apps/server/src/server.ts:296-299`, `:488`, `:565-570`; `apps/server/src/room.ts:109`, `:180-188`; `packages/shared/src/constants.ts:39` |
| `join` só no lobby. Socket que cai só desliga a vaga, que continua ocupada; `toLobby` remove só bots. Não existe mensagem de saída. Na partida, quem não comanda nenhuma de 4 peças seguidas perde a vaga na partida (AFK). | `room.ts:180-188`, `:204-218`, `:442-449`, `:376-382`; `packages/shared/src/net.ts:51-56` |
| A primeira arena (`create`) é a única anfitriã; quando ela cai, ninguém herda o papel. Arena que recarrega manda `create` (sala nova) ou, com `?room=`, `watch` (espectadora). | `room.ts:98-100`, `:164-168`, `:207`; `apps/server/test/room-guess.test.ts:287-299`; `apps/arena/src/main.ts:140` |
| `resume` só funciona com a sala ainda viva. Reiniciar o servidor (1012) encerra e apaga todas as salas. | `server.ts:641-650`, `:710-714` |
| Convite com escopo não vira TV: `create` e `watch` recusam conexão com `scope`. | `server.ts:591-593`, `:617-620` |
| A arena desenha em `runRenderLoop`, na mesma thread da página. | `apps/arena/src/main.ts:209-212` |
| O E2E já injeta script na página com `addInitScript` (em texto, por causa do `__name` do tsx). | `tests/e2e/eight-screens.ts:162-163` |

## O que a plataforma garante

- **Layout `standard`.** A especificação define 17 posições (0-16): 0-3 grupo da direita (baixo, direita, esquerda, cima), 4-5 ombros, 6-7 gatilhos, 8-9 centro, 10-11 clique dos analógicos, 12-15 cruz, 16 botão central. `mapping` vale `"standard"` só quando o navegador reconhece o layout; senão vale `""` ([W3C Gamepad, rascunho](https://w3c.github.io/gamepad/); [versão TR](https://www.w3.org/TR/gamepad/)). Controles acessíveis (Xbox Adaptive Controller, PlayStation Access) devem herdar o layout do modelo padrão (mesma fonte).
- **`id` sem formato.** A especificação deixa o texto livre e proíbe número de série ou endereço Bluetooth. Detecção de marca é heurística. Dois controles do mesmo modelo podem ter o mesmo `id`.
- **Gesto.** `getGamepads()` devolve lista vazia até haver um gesto numa página com atenção do usuário. Contam botão apertado e eixo movido o bastante ([W3C](https://w3c.github.io/gamepad/#dfn-gamepad-user-gesture); [MDN, usar a Gamepad API](https://developer.mozilla.org/en-US/docs/Web/API/Gamepad_API/Using_the_Gamepad_API)). Portanto `gamepadconnected` não prova que alguém quer jogar: entrar exige ✕/A explícito.
- **Permissions Policy.** Sem a permissão `"gamepad"` (padrão `self`), `getGamepads()` lança `SecurityError`. Um iframe de outra origem precisa de `allow="gamepad"` ([W3C](https://w3c.github.io/gamepad/)).
- **Contexto seguro.** O Chromium anunciou exigir HTTPS ([intent to ship](https://groups.google.com/a/chromium.org/g/blink-dev/c/B1QUuICApvc/m/RRxZLqG4HQAJ), [issue 40221455](https://issues.chromium.org/issues/40221455)); a exigência foi revertida na especificação ([w3c/gamepad#120](https://github.com/w3c/gamepad/pull/120)). O `npm run duel` serve HTTP na LAN: comportamento em aparelho `nm`, medir na P0.
- **Índice.** Ao reconectar, o navegador reusa o menor índice livre. Índice não identifica o jogador.

### Suporte por navegador

Fonte: dados de compatibilidade da MDN para [`Gamepad`](https://github.com/mdn/browser-compat-data/blob/main/api/Gamepad.json) e [`Navigator.getGamepads`](https://github.com/mdn/browser-compat-data/blob/main/api/Navigator.json) (versão em que entrou). A coluna do meio mede `getGamepads()` sem prefixo, a forma que `main.ts:382` usa.

| Navegador | `getGamepads()` | `vibrationActuator` |
|---|---|---|
| Chrome desktop / Android | 35 (21 com prefixo `webkit`) / 35 (25 com prefixo) | 68 / igual |
| Edge | 12 | 79 (Chromium) |
| Firefox desktop / Android | 29 / 32 | não ([`hapticActuators`](https://developer.mozilla.org/en-US/docs/Web/API/Gamepad/hapticActuators) é não padrão e obsoleto) |
| Safari macOS | 10.1 | 16.4 ([notas do Safari 16.4](https://developer.apple.com/documentation/safari-release-notes/safari-16_4-release-notes)) |
| Safari iOS 16+ | sim | não |
| WebView Android | sim | não |

### Identificação e diferenças conhecidas

- A lista do Chromium ([`gamepad_id_list.cc`](https://chromium.googlesource.com/chromium/src/+/main/device/gamepad/gamepad_id_list.cc)) contém os pares fabricante/produto Sony `054c` (`05c4`, `09cc`, `0ce6`, `0df2`) e Microsoft `045e` (`02ea`, `0b12`, `0b13`). Ela confirma o par, não o texto de `Gamepad.id`. `054c:0ce6` é o DualSense ([nondebug/dualsense](https://github.com/nondebug/dualsense)). Nome do modelo dos outros pares e qual deles é USB ou Bluetooth: `nm`.
- Texto de `id` por navegador: `nm`. Exemplos de fontes secundárias servem só de hipótese para fixtures: Chrome `DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)`, Firefox `054c-0ce6-DualSense Wireless Controller`, XInput no Windows `Xbox 360 Controller (XInput STANDARD GAMEPAD)` sem fabricante. A P0 grava os `id` reais.
- `mapping` vazio no Firefox: há um relato histórico com DualSense no Firefox 131 ([bug 1922925](https://bugzilla.mozilla.org/show_bug.cgi?id=1922925)), fechado como WORKSFORME. Comportamento atual no Linux: `nm`. Se ocorrer, o código atual aplica o mapa errado (`main.ts:387`).
- Botão PS/Guia (16) interceptado pelo sistema, clique do touchpad como botão 17, troca do `id` entre USB e Bluetooth: `nm`. Nenhum desses botões entra no mapa.

## Cenários

**(a) Controle pareado ao celular em `/play/`.** Já funciona na tela de jogo. Faltam:
- recusar `mapping` vazio com aviso;
- lobby e magia por botão;
- um só controle por celular;
- rótulos de marca;
- vibração no controle.

A página precisa ficar visível; a tela apagada solta tudo (`main.ts:370-374`).

**(b) Controles ligados ao computador da arena, sem celular.** Uma vaga por controle.
- **Entrada:** só no lobby (`room.ts:181`). A arena anfitriã mostra «Aperte ✕/A para entrar». A ordem do primeiro ✕/A define a vaga (Controle 1, 2...), não o índice do navegador. Cruz escolhe personagem, ✕/A confirma, Options/Menu marca pronto. Celulares e controles locais dividem as 7 vagas.
- **Sair:** segurar View/Create por 2 s é *desconectar com reserva*. A arena fecha o socket daquele controle e a vaga fica ocupada como «desconectada», igual a celular que caiu (`room.ts:204-218`). Na partida, a regra de AFK tira a pessoa da partida (`room.ts:376-382`). Liberar a vaga para outra pessoa exige mudança fora da P1: uma mensagem `leave` em `net.ts` e um `Room.leave` que zere a posição.
- **Identidade:** a vaga pertence ao índice do controle enquanto ele está ligado. Ao desconectar, a arena guarda o `id` junto da reserva. O retorno automático só ocorre quando um único controle reservado tem o mesmo `id`. Sem correspondência, o controle entra como novo. Com empate (dois controles iguais caídos), a arena pede «aperte ✕/A e escolha sua vaga» e não decide sozinha.

**(c) Navegador de Smart TV ou console.** Se o navegador da TV expõe a Gamepad API, (c) é o cenário (b) rodando na TV.
- **Samsung e LG:** a AWS lista controle Xbox completo e DualSense parcial em Samsung 2023+ com Tizen OS 9+ e em LG 2024+ com webOS 25+ ([GameLift Streams](https://docs.aws.amazon.com/gameliftstreams/latest/developerguide/compatible-devices-browsers.html)). Isso vale para o cliente deles, não para o nosso WebGL.
- **Xbox:** `navigator.gamepadInputEmulation = "gamepad"` está documentado para aplicativos UWP ([Microsoft Learn](https://learn.microsoft.com/en-us/windows/uwp/xbox-apps/how-to-disable-mouse-mode)). No navegador do Xbox: `nm`.
- **PS5:** navegador `nm`.
- **Desempenho:** WebGL na TV `nm`. O E2E em GPU de software deu 2,95 FPS (`docs/0003-jogabilidade-e-elenco.md:49`) e não estima TV nenhuma.

A P2 traz a matriz de aparelhos, sem promessa de suporte.

## Opções de arquitetura para (b)

| Critério | A. Vagas locais na arena, um WS por controle (recomendada) | A'. Um WS da arena multiplexando vagas | B. Página local separada (`/pad/`) |
|---|---|---|---|
| Latência | Mesmo caminho de rede do celular, sem o salto do Wi-Fi do celular. A leitura divide a thread com o desenho (`apps/arena/src/main.ts:209-212`): medir na P1. | Igual a A. | Igual a A. Ler o controle em outra janela, ou num iframe, enquanto a arena está em tela cheia: `nm`, testar antes de usar como critério. |
| Convite e acesso | Usa o cookie da própria arena. Quem tem convite com escopo não abre arena (`server.ts:593`), então não cria vaga local. | Precisa de regra nova: só a anfitriã pode mandar comando de vaga. | Precisa decidir se `/pad/` aceita convite; mesma origem resolve o cookie. |
| Limites e trapaça | Cada controle tem seu balde (`server.ts:565-570`) e sua vaga (`room.ts:109`). 7 controles + 1 arena = 8 sockets de 64 (`server.ts:296`, `:488`). Nada muda na física autoritativa. | Um balde de 40/s para 7 vagas: só as repetições, 7 × 20 = 140 msg/s, já passam do limite, e as bordas somam mais. Exige balde por vaga. | Como A. |
| Mudança no servidor | Nenhuma na P1. | Mensagem nova no protocolo, regra de anfitriã, balde por vaga, testes de servidor. | Nenhuma, mas uma página nova para manter. |
| Reuso | Importa `input.ts` (puro) e o fluxo `join/resume` do controle. | Reusa `input.ts`; protocolo novo. | Reusa todo `/play/`. |

**Por que A:** é a única opção sem código novo de servidor e sem afrouxar o balde por conexão. Mantém a regra «uma conexão, uma vaga» que o servidor já defende. A arena lê os controles num `setInterval` de 8 ms próprio, separado do `runRenderLoop`. Isso tenta reduzir o atraso, mas não isola a leitura: um quadro longo ainda bloqueia a thread. O intervalo entre leituras sob carga é medido na P1.

### Recarga da arena e reinício do servidor (decisão da P1)

- **Recarga com o servidor vivo:** a arena guarda no `sessionStorage` o código da sala e os `seatToken` das vagas locais. Ao recarregar com esses dados, ela manda `watch` (não `create`) no socket da arena e vira espectadora, porque a anfitriã não volta (`room.ts:164-168`, `:207`). Esse socket fica preso à sala: um `resume` nele devolve `wrong_phase` (`server.ts:617-624`, `:641-642`). Por isso a espectadora abre **um socket novo por `seatToken`** e manda `resume` em cada um (`server.ts:641-650`, `room.ts:191-200`). Ela não manda `join`: só a arena anfitriã cria vaga local nova. A espectadora também não configura nem inicia partida. A partida em curso termina normalmente. Para jogar de novo, cria-se sala nova e todos entram outra vez.
- **`bad_token` num `resume`:** vale só para aquela vaga. O servidor responde assim também a token desconhecido ou fora do escopo (`server.ts:643-646`). A arena descarta aquele token e aquela vaga e segue com as outras; a sala não é recriada.
- **Sala perdida:** um fechamento 1012 prova que a sala acabou (`server.ts:713-714`): os tokens já não valem. Um `no_room` no `watch` da sala antiga **não** prova sozinho, porque uma conexão com escopo (sessão vencida, convite ainda válido, `server.ts:480-492`) recebe `no_room` sem que o servidor procure a sala (`:620`). Por isso, depois desse `no_room`, a arena manda `create` no mesmo socket, que ainda está sem sala. Só com acesso pleno o `create` cria sala (`:591-593`). Se vier `role` de anfitriã, o acesso é pleno e a sala antiga acabou (`:621-622`): a arena descarta tokens e código, fica com a sala nova, e cada controle precisa de ✕/A de novo. Se o `create` também der `no_room` (escopo), ou qualquer outro erro, a arena guarda tokens e código e pede novo acesso: recarregar leva ao login.
- **Mudança de servidor que daria mais, fora da P1:** um token de anfitriã. O `role` entregaria o token e uma nova `ArenaMsg` reclamaria o papel; `Room.addArena` aceitaria quem tem o token. Isso abre exceção à regra «ninguém herda» (#78) e pede revisão de segurança própria.

## Mapeamento

Mantém o mapa atual (`input.ts:79-84`) e acrescenta só o que está livre. Rótulos do DualShock 4 iguais aos do DualSense, salvo Share/Options.

| Ação | Índice `standard` | DualSense | Xbox |
|---|---|---|---|
| Queda dura / confirmar | 0 | ✕ | A |
| Girar Z + / cancelar | 1 | ○ | B |
| Girar Z − | 2 | □ | X |
| Guardar (vaga 1) | 3 | △ | Y |
| Girar Y − / + | 4 / 5 | L1 / R1 | LB / RB |
| Guardar (vaga 2, Hugo) | 6 | L2 | LT |
| Queda suave (segurar) | 7 | R2 | RT |
| **Novo:** magia de sombra (abre o seletor; cruz escolhe, ✕/A lança, ○/B fecha); segurar 2 s no lobby local = desconectar com reserva | 8 | Create | View |
| **Novo:** magia de luz; no lobby, pronto | 9 | Options | Menu |
| Girar X − / + | 10 / 11 (e analógico direito vertical, P2) | L3 / R3 | LS / RS |
| Mover (frente, trás, esquerda, direita) | 12-15 e analógico esquerdo | Cruz | D-pad |
| Não usar | 16, 17 | PS, touchpad | Guia |

## Rótulos (glyphs)

Função pura `padFamily(id, mapping)`:
1. `mapping !== "standard"` → `unknown`. Na P0 e na P1, o aviso diz «controle não reconhecido: use o toque ou o teclado», e o controle não manda comando. Sem rótulo de marca.
2. `/054c|dualsense|dualshock/i` → `playstation`.
3. `/045e|xbox|xinput/i` → `xbox`.
4. Senão → `generic`, com rótulos de posição: «baixo», «direita», «esquerda», «cima» do grupo da direita.

Na P2, o jogador pode trocar a família nas opções (fica no `localStorage`). Desenhar os símbolos como texto ou SVG próprio (✕ ○ □ △, A B X Y), sem logotipo de fabricante. Nome e marca seguem o limite de direitos de `docs/0003-jogabilidade-e-elenco.md:32`.

## Vibração

- Detectar `pad.vibrationActuator`, chamar `playEffect('dual-rumble', …)` dentro de `try` e tratar a promessa rejeitada ([MDN `vibrationActuator`](https://developer.mozilla.org/en-US/docs/Web/API/Gamepad/vibrationActuator), [MDN `playEffect`](https://developer.mozilla.org/en-US/docs/Web/API/GamepadHapticActuator/playEffect)). Uma chamada nova substitui a anterior.
- Eventos: queda dura (fraco, 40 ms), bloco caiu da torre (forte, 150 ms), magia recebida (dois pulsos), vitória (300 ms). Nada contínuo.
- `trigger-rumble`: a especificação define o efeito e os parâmetros. Suporte por controle e navegador: `nm`, alvo do experimento da P2.
- Sem vibração (Firefox, iOS, WebView): segue sem erro. No cenário (a), o celular mantém `navigator.vibrate` (`main.ts:31-34`).
- Opção de intensidade 0 / 50 / 100 %, por controle.

## Remapeamento e acessibilidade (P2)

- Tela «aperte o botão para…» por ação, salva por `id` + família. Dois controles iguais compartilham o mapa, porque o `id` não é único.
- Com mapa salvo, um controle com `mapping === ""` passa a mandar comandos pelo mapa salvo. Sem mapa salvo, continua sem comando, como na P0.
- Zona morta ajustável (hoje fixa em 0,5, `input.ts:85`) e modo de um analógico só.
- Nenhuma ação obrigatória só no clique do analógico (L3/R3 é difícil para muita gente): o giro X ganha o analógico direito.
- Queda suave com opção segurar ou alternar. A direção já repete sem toque rápido (`input.ts:13-24`). Base: [XAG 107](https://learn.microsoft.com/en-us/xbox/accessibility/xbox-accessibility-guidelines/107).
- Controle acessível com `mapping` `standard` entra sem caso especial.

## Testes

**Unidade (vitest, sem navegador).** Separar de `pollPads` uma função pura `readPad(gp: GamepadLike, savedMap?)` → `{ actions, family, ok }`. Fakes são objetos simples `{ id, index, mapping, connected, timestamp, axes, buttons: [{ pressed, value, touched }], vibrationActuator }`. Casos:
- `mapping ""` sem mapa salvo não gera ação; com mapa salvo (P2), gera.
- Tabela de `id` (fixtures reais da P0) → família.
- Analógico direito e zona morta configurável.
- Máquina de vagas locais:
  - ordem do ✕/A define a vaga;
  - desconectar com reserva;
  - retorno com um único `id` igual;
  - empate pede escolha;
  - índice reaproveitado por outro controle;
  - 1012 descarta todos os tokens e cria sala nova; `no_room` no `watch` seguido de `create` com `role` de anfitriã também; `no_room` no `create` (escopo) ou outro erro guarda tokens e código e pede novo acesso; `bad_token` num `resume` descarta só aquela vaga.
- Despachante de vibração com atuador falso que registra chamadas e outro que rejeita.

**E2E (Playwright).** Controles simulados tornam o teste reproduzível e independente de hardware ([`addInitScript`](https://playwright.dev/docs/api/class-browsercontext#browser-context-add-init-script)):
1. Injetar, em texto como em `tests/e2e/eight-screens.ts:162-163`, um `navigator.getGamepads = () => window.__pads`.
2. Para conectar, disparar `new Event('gamepadconnected')` com `gamepad` definido por `Object.defineProperty`. O construtor de `GamepadEvent` exige um `Gamepad` real.
3. Roteiro: dois controles falsos entram na arena, escolhem personagem, ficam prontos com um celular emulado e mandam `move`. A sala mostra 3 vagas e `dropped.rate` fica em 0.
4. Desconectar e reconectar um controle retoma a mesma vaga.
5. Empate: dois controles com o mesmo `id` caem e voltam em ordem inversa; nenhum retoma sozinho, e a arena pede a escolha.
6. Recarregar a arena no meio da partida: ela volta como espectadora com `watch`, abre um socket por `seatToken` com `resume`, sem `join`; as duas vagas locais retomam e a partida termina.
7. Um dos dois tokens salvos é inválido: aquela vaga recebe `bad_token` e é descartada; a outra retoma e a sala continua.
8. Reiniciar o servidor (1012): a arena cria sala nova e os controles precisam de ✕/A.
9. Sessão vencida com convite válido: a arena recarrega com escopo, recebe `no_room` no `watch` e no `create`, guarda tokens e código e pede novo acesso; nenhuma sala nova nasce.

**Manual.** Matriz curta com aparelhos reais: `id` lido, `mapping`, todos os botões, vibração, tempo até a primeira ação.

## Riscos

- ⚠️ Arena sem foco ou escondida: se a leitura para, os controles locais param. Comportamento `nm`, testar na P1. Mitigar com faixa «clique na arena para voltar» e soltar tudo, como `main.ts:370-374`.
- Thread única: com WebGL lento, a leitura atrasa mesmo com intervalo próprio. Medir na P1.
- HTTP na LAN pode bloquear a API em algum Chromium. Medir na P0.
- `mapping` vazio em controles genéricos: até a P2 ficam fora, e o jogador usa toque ou teclado.
- Steam, DS4Windows e ferramentas parecidas podem apresentar um DualSense como Xbox (`nm`). O rótulo fica errado, não a jogabilidade.
- Recarga da arena perde a anfitriã: a sala só termina a partida em curso. Reinício do servidor perde a sala inteira.
- Vaga desconectada continua ocupada: com 7 vagas cheias, ninguém novo entra até a sala acabar.
- Muitos controles Bluetooth no mesmo adaptador: limite e latência `nm`.
- Marcas e símbolos de fabricante sem licença: usar desenho próprio.

## Fases

**P0. Cenário (a) completo no celular.** DoD:
- [ ] `mapping !== "standard"` não gera comando e mostra «use o toque ou o teclado» (teste de unidade).
- [ ] Lobby por controle: cruz escolhe, ✕/A confirma, Options/Menu marca pronto.
- [ ] Magias nos botões 8 e 9, com seletor de alvo pela cruz (testes de unidade de `readPad` e do seletor).
- [ ] Só o primeiro controle do celular comanda a vaga.
- [ ] Rótulos por família na ajuda do controle.
- [ ] `npm run check` verde.
- [ ] Fixture com `id` e `mapping` reais de pelo menos: Android Chrome + DualSense Bluetooth, iOS Safari 16+ + Xbox Bluetooth, Chrome desktop + DualShock 4 USB.
- [ ] Resultado em HTTP da LAN anotado.

**P1. Cenário (b) com a opção A.** DoD:
- [ ] Módulo de vagas locais reusando `input.ts`; só a arena anfitriã cria vaga nova (`join`).
- [ ] Diff em `apps/server` e `packages/shared/src/net.ts` = 0 linhas.
- [ ] E2E com 2 controles falsos + 1 celular emulado: entram, jogam e terminam a partida; `dropped.rate` = 0.
- [ ] Desconectar com reserva e retorno pelo único `id` igual (E2E).
- [ ] Empate de `id` não retoma sozinho e pede escolha (E2E).
- [ ] Recarga da arena com servidor vivo: volta como espectadora com `watch`, abre um socket novo por `seatToken` com `resume`, não manda `join`, e a partida em curso termina; «jogar de novo» leva a sala nova (E2E).
- [ ] `bad_token` num `resume` descarta só aquela vaga e a sala continua (E2E).
- [ ] 1012, ou `no_room` no `watch` seguido de `create` aceito: tokens descartados, sala nova, novas entradas (E2E).
- [ ] Conexão com escopo (sessão vencida, convite válido): `no_room` no `watch` e no `create` guarda tokens e código, pede novo acesso e não cria sala (unidade e E2E).
- [ ] Intervalo entre leituras medido com a arena desenhando (p50 e p95 em `performance.now()`), anotado.
- [ ] Arena sem foco: comportamento medido em Chrome e Firefox, anotado.
- [ ] Vibração no controle local com atuador falso (unidade).
- [ ] Partida real com 2 controles físicos no computador da arena, registrada.

**P2. Ajuste e alcance.** DoD:
- [ ] Remapeamento por controle e zona morta ajustável, salvos e testados, incluindo `mapping ""` com mapa salvo.
- [ ] Analógico direito gira X.
- [ ] Opção segurar/alternar na queda suave.
- [ ] Troca manual de família.
- [ ] Matriz de pelo menos 2 Smart TVs ou consoles com resultado (funciona / não funciona / FPS medido).
- [ ] Experimento de `trigger-rumble` com conclusão escrita.

## Perguntas abertas

1. Basta que a arena recarregada só termine a partida em curso, ou vale abrir o trabalho do token de anfitriã (mudança de servidor, revisão de segurança)?
2. Desconectar com reserva serve, ou a saída que libera a vaga (`leave`, mudança de servidor) entra antes da P1?
3. Nome da vaga local: «Controle 1…7» automático, ou teclado na tela?
4. Magia de sombra em View/Create e de luz em Options/Menu serve, ou prefere outra combinação?
5. Vibração do controle começa ligada ou desligada?
6. Quais controles e aparelhos temos para a matriz (DualShock 4, DualSense, Xbox One/Series; Android, iPhone, Windows, macOS, TV)?
7. O duelo (`apps/duel`) também precisa de controle, ou só as salas?
8. A P0 pode exigir HTTPS na LAN se o Chromium bloquear a API em HTTP?
