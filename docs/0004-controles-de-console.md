# Controles de PlayStation e Xbox: plano

**Decisão proposta:** fechar primeiro o controle pareado ao celular (cenário a). Depois, levar os controles ligados ao computador da arena como **vagas locais**: a própria página `/arena/` lê cada controle e abre, para cada um, um WebSocket que usa o protocolo atual de celular (`join`, `pick`, `ready`, `cmd`, `resume`). O servidor não muda. Este documento é plano, não código. Números sem medição nesta rodada aparecem como `nm`.

## Estado atual (medido no código)

| O que existe | Onde |
|---|---|
| Só o controle (`/play/`) lê gamepad. Arena, servidor, `packages` e duelo não têm nenhuma ocorrência de `gamepad`. | `apps/controller/src/main.ts:377-399`; busca `rg -i gamepad apps/arena apps/server apps/duel packages` = 0 |
| Mapa fixo do layout `standard`: 0 queda dura, 1/2 giro Z ±, 3 guardar 0, 4/5 giro Y ∓/±, 6 guardar 1, 7 queda suave, 10/11 giro X ∓/±, 12-15 cruz direcional. Botões 8, 9, 16 e 17 sem uso. | `apps/controller/src/input.ts:79-84` |
| Analógico esquerdo (eixos 0 e 1) com zona morta fixa de 0,5; o direito é ignorado. | `input.ts:85-97` |
| O código lê `pressed`, não `value`: o limiar dos gatilhos é o do navegador. `mapping` não é conferido: um controle com `mapping === ""` recebe o mapa `standard` mesmo assim. | `main.ts:387` |
| Leitura por `requestAnimationFrame`, só enquanto há controle; começa no `gamepadconnected`. Ao desconectar, solta o que estava apertado. | `main.ts:380-399` |
| Toque, teclado e controle passam pela mesma `Edges`: envia na borda, repete direção segurada, teto de 20 msg/s. | `input.ts:13-15`, `input.ts:103-145` |
| Todo controle no mesmo celular vira fonte `pad:<index>` da **mesma** vaga. | `main.ts:389-390` |
| O controle só age na tela de jogo. Escolha de personagem, pronto e magia não têm botão de controle; magia só tem teclado (M, N, 1-7). | `main.ts:274-281`, `main.ts:347-358` |
| Aba escondida ou sem foco solta tudo. | `main.ts:370-374` |
| Vibração só do celular (`navigator.vibrate`, 20 ms na queda dura); nada no controle. | `main.ts:31-34`, `main.ts:280` |
| Testes: mapa de botões e zona morta; 2 s segurando esquerda por toque, teclado e controle. Não há teste de `pollPads`, `mapping`, `id` nem vibração. | `apps/controller/test/input.test.ts:43-48`, `:54-92` |
| Servidor: balde de 60 mensagens e 40/s **por conexão**; 64 sockets por IP; uma conexão ocupa uma vaga; 7 vagas. | `apps/server/src/server.ts:296-299`, `:565-570`; `apps/server/src/room.ts:109`, `:180-188`; `packages/shared/src/constants.ts:39` |
| Convite com escopo não vira TV: `create` e `watch` recusam conexão com `scope`. | `server.ts:591-593`, `:617-620` |
| O E2E já injeta script na página com `addInitScript` (em texto, por causa do `__name` do tsx). | `tests/e2e/eight-screens.ts:162-163` |

## O que a plataforma garante

- **Layout `standard`.** A especificação define 17 posições (0-16): 0-3 grupo da direita (baixo, direita, esquerda, cima), 4-5 ombros, 6-7 gatilhos, 8-9 centro, 10-11 clique dos analógicos, 12-15 cruz, 16 botão central. `mapping` vale `"standard"` só quando o navegador reconhece o layout; senão vale `""` ([W3C Gamepad, rascunho](https://w3c.github.io/gamepad/); [versão TR](https://www.w3.org/TR/gamepad/)). Controles acessíveis (Xbox Adaptive Controller, PlayStation Access) devem herdar o layout do modelo padrão (mesma fonte).
- **`id` sem formato.** A especificação deixa o texto livre e proíbe número de série ou endereço Bluetooth. Detecção de marca é heurística, nunca garantia.
- **Gesto.** `getGamepads()` devolve lista vazia até haver um gesto de controle numa página com atenção do usuário; um controle já ligado ao abrir a página só aparece depois de um botão ([W3C](https://w3c.github.io/gamepad/); [MDN, usar a Gamepad API](https://developer.mozilla.org/en-US/docs/Web/API/Gamepad_API/Using_the_Gamepad_API)).
- **Permissions Policy.** Sem a permissão `"gamepad"` (padrão `self`), `getGamepads()` lança `SecurityError`. Um iframe de outra origem precisa de `allow="gamepad"` ([W3C](https://w3c.github.io/gamepad/)).
- **Contexto seguro.** O Chromium anunciou exigir HTTPS ([intent to ship](https://groups.google.com/a/chromium.org/g/blink-dev/c/B1QUuICApvc/m/RRxZLqG4HQAJ), [issue 40221455](https://issues.chromium.org/issues/40221455)); a exigência foi revertida na especificação ([w3c/gamepad#120](https://github.com/w3c/gamepad/pull/120)). O `npm run duel` serve HTTP na LAN: conferir em aparelho, não supor.
- **Índice.** Ao reconectar, o navegador reusa o menor índice livre. Índice não identifica o jogador.

### Suporte por navegador

Fonte: [dados de compatibilidade da MDN](https://github.com/mdn/browser-compat-data/blob/main/api/Gamepad.json) (versão em que entrou).

| Navegador | Gamepad API | `vibrationActuator` |
|---|---|---|
| Chrome desktop / Android | 21 / sim | 68 / sim |
| Edge | 12 | sim (Chromium) |
| Firefox desktop / Android | 29 / 32 | não ([`hapticActuators`](https://developer.mozilla.org/en-US/docs/Web/API/Gamepad/hapticActuators) é não padrão e obsoleto) |
| Safari macOS | 10.1 | 16.4 ([notas do Safari 16.4](https://developer.apple.com/documentation/safari-release-notes/safari-16_4-release-notes)) |
| Safari iOS 16+ | sim | não |
| WebView Android | sim | não |

### Strings `id` e diferenças conhecidas

- Identificadores USB que o Chromium reconhece ([`gamepad_id_list.cc`](https://chromium.googlesource.com/chromium/src/+/main/device/gamepad/gamepad_id_list.cc)): Sony `054c` com `05c4`/`09cc` (DualShock 4 v1/v2), `0ce6` (DualSense), `0df2` (DualSense Edge); Microsoft `045e` com `02ea` (Xbox One S), `0b12` (Series, USB), `0b13` (Series, Bluetooth).
- Formatos observados (fontes secundárias, para montar fixtures, não para confiar): Chrome `DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)`; Firefox `054c-0ce6-DualSense Wireless Controller`; Chrome no Windows com XInput `Xbox 360 Controller (XInput STANDARD GAMEPAD)`, sem fabricante e igual para clones; DualShock 4 no Chrome macOS pode chegar como `Wireless Controller (STANDARD GAMEPAD)`. P0 grava os `id` reais dos aparelhos de teste.
- Firefox no Linux: DualSense com `mapping` vazio e índices crus ([bug 1922925](https://bugzilla.mozilla.org/show_bug.cgi?id=1922925)). O código atual aplicaria o mapa errado (`main.ts:387`).
- Botão PS / Guia (16): o sistema operacional costuma interceptar. Clique do touchpad: costuma vir como 17, fora das 17 posições do padrão. Nenhum dos dois entra no mapa.
- USB e Bluetooth mudam o `id` (Xbox Series `0b12` × `0b13`) e podem mudar o caminho de driver. Latência e bateria: `nm`.

## Cenários

**(a) Controle pareado ao celular em `/play/`.** Já funciona na tela de jogo. Faltam: recusar `mapping` vazio com aviso, lobby e magia por botão, um só controle por celular, rótulos de marca e vibração no controle. A página precisa ficar visível; a tela apagada solta tudo (`main.ts:370-374`).

**(b) Controles ligados ao computador da arena, sem celular.** Uma vaga por controle. No lobby, a arena mostra «Aperte ✕/A para entrar». A ordem do primeiro aperto define a vaga (Controle 1, 2...), não o índice do navegador. Cruz escolhe personagem, ✕/A confirma, Options/Menu marca pronto, View/Create segurado 2 s sai da vaga. Controle desconectado deixa a vaga como «desconectada», igual a celular que caiu; o mesmo `id` reconectado no lobby ou na partida retoma a vaga. Celulares e controles locais dividem as 7 vagas.

**(c) Navegador de Smart TV ou console.** Se o navegador da TV expõe a Gamepad API, (c) é o cenário (b) rodando na TV. A AWS lista controle Xbox completo e DualSense parcial em Samsung 2023+ e LG 2024+ ([GameLift Streams](https://docs.aws.amazon.com/gameliftstreams/latest/developerguide/compatible-devices-browsers.html)), mas isso vale para o cliente deles, não para o nosso WebGL. No Xbox, o navegador antigo usava o controle como mouse até a página pedir `navigator.gamepadInputEmulation = "gamepad"` ([Microsoft Learn](https://learn.microsoft.com/en-us/windows/uwp/xbox-apps/how-to-disable-mouse-mode)). Navegador do PS5: `nm`. Desempenho de WebGL na TV: `nm`; o E2E em GPU de software deu 2,95 FPS (`docs/0003-jogabilidade-e-elenco.md:49`), o que não estima TV nenhuma. Plano: matriz de aparelhos na P2, sem prometer suporte.

## Opções de arquitetura para (b)

| Critério | A. Vagas locais na arena, um WS por controle (recomendada) | A'. Um WS da arena multiplexando vagas | B. Página local separada (`/pad/`) |
|---|---|---|---|
| Latência | Igual à do celular: controle → arena → servidor → arena. Sem salto de Wi-Fi do celular. | Igual a A. | Igual, mas a leitura só ocorre na janela com foco: com a arena em tela cheia, a outra janela não recebe controle. Em iframe dentro da arena, recebe, mas são N apps completos. |
| Convite e acesso | Usa o cookie da própria arena. Quem tem convite com escopo não abre arena (`server.ts:593`), então não cria vaga local. | Precisa de regra nova: só a anfitriã pode mandar comando de vaga. | Precisa decidir se `/pad/` aceita convite; mesma origem resolve o cookie. |
| Limites e trapaça | Cada controle tem seu balde de 40/s e sua vaga (`room.ts:109`). 7 sockets por IP cabem em 64. Nada muda na física autoritativa. | Um balde para 7 vagas: 7 × 20 msg/s = 140 > 40. Exige balde por vaga e confiar na arena para dizer a vaga. | Como A. |
| Mudança no servidor | Nenhuma para P1. Opcional depois: marcar `local` no `SeatInfo` para a UI. | Mensagem nova no protocolo, regra de anfitriã, balde por vaga, testes de servidor. | Nenhuma, mas uma página nova para manter. |
| Reuso | Importa `input.ts` (puro) e o fluxo `join/resume` do controle. | Reusa `input.ts`; protocolo novo. | Reusa todo `/play/`. |

**Por que A:** é a única opção sem código novo de servidor e sem afrouxar o balde por conexão. Mantém a regra «uma conexão, uma vaga» que o servidor já defende. Não depende de duas janelas com foco ao mesmo tempo. O custo fica na arena: ela precisa ler os controles em laço próprio (`setInterval` de 8 ms), separado do desenho, para que um quadro lento não atrase a entrada. Recomendo liberar as vagas locais só na arena anfitriã (pergunta 1).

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
| **Novo:** magia de sombra (abre o seletor; cruz escolhe, ✕/A lança, ○/B fecha) | 8 | Create | View |
| **Novo:** magia de luz; no lobby, pronto | 9 | Options | Menu |
| Girar X − / + | 10 / 11 (e analógico direito vertical, novo) | L3 / R3 | LS / RS |
| Mover (frente, trás, esquerda, direita) | 12-15 e analógico esquerdo | Cruz | D-pad |
| Não usar | 16, 17 | PS, touchpad | Guia |

## Rótulos (glyphs)

Função pura `padFamily(id, mapping)`:
1. `mapping !== "standard"` → `unknown`: aviso «controle não reconhecido; use o remapeamento» e nenhum rótulo de marca.
2. `/054c|dualsense|dualshock/i` → `playstation`.
3. `/045e|xbox|xinput/i` → `xbox`.
4. Senão (inclui `Wireless Controller` sem fabricante) → `generic`, com rótulos de posição: «baixo», «direita», «esquerda», «cima» do grupo da direita.

O jogador pode trocar a família nas opções (fica no `localStorage`). Desenhar os símbolos como texto ou SVG próprio (✕ ○ □ △, A B X Y), sem logotipo de fabricante; nome e marca seguem o limite de direitos de `docs/0003-jogabilidade-e-elenco.md:32`.

## Vibração

- Detectar `pad.vibrationActuator`, chamar `playEffect('dual-rumble', …)` dentro de `try` e tratar a promessa rejeitada ([MDN `vibrationActuator`](https://developer.mozilla.org/en-US/docs/Web/API/Gamepad/vibrationActuator), [MDN `playEffect`](https://developer.mozilla.org/en-US/docs/Web/API/GamepadHapticActuator/playEffect)). Uma chamada nova substitui a anterior.
- Eventos: queda dura (fraco, 40 ms), bloco caiu da torre (forte, 150 ms), magia recebida (dois pulsos), vitória (300 ms). Nada contínuo.
- `trigger-rumble` só como experimento P2 (Xbox no Chromium, segundo a especificação).
- Sem vibração (Firefox, iOS, WebView): segue sem erro. No cenário (a), o celular mantém `navigator.vibrate` (`main.ts:31-34`).
- Opção de intensidade 0 / 50 / 100 %, por controle.

## Remapeamento e acessibilidade

- Tela «aperte o botão para…» por ação, salva por `id` + família. Dois controles iguais compartilham o mapa: o `id` não é único.
- Zona morta ajustável (hoje fixa em 0,5, `input.ts:85`) e modo de um analógico só.
- Nenhuma ação obrigatória só no clique do analógico (L3/R3 é difícil para muita gente): o giro X ganha o analógico direito.
- Queda suave com opção segurar ou alternar; a direção repete sem toque rápido (já é assim, `input.ts:13-15`). Base: [XAG 107](https://learn.microsoft.com/en-us/xbox/accessibility/xbox-accessibility-guidelines/107).
- Controle acessível com `mapping` `standard` entra sem caso especial.

## Testes

**Unidade (vitest, sem navegador).** Separar de `pollPads` uma função pura `readPad(gp: GamepadLike)` → `{ actions, family, ok }`. Fakes são objetos simples `{ id, index, mapping, connected, timestamp, axes, buttons: [{ pressed, value, touched }], vibrationActuator }`. Casos:
- `mapping ""` não gera ação.
- Tabela de `id` (Chrome, Firefox, Safari, XInput, genérico) → família.
- Analógico direito e zona morta configurável.
- Máquina de vagas locais: ordem de aperto, saída segurada, reconexão pelo mesmo `id`, índice reaproveitado por outro controle.
- Remapeamento aplicado antes de `Edges`.
- Despachante de vibração com atuador falso que registra chamadas e outro que rejeita.

**E2E (Playwright).** O navegador headless não vê HID ([`addInitScript`](https://playwright.dev/docs/api/class-browsercontext)):
1. Injetar, em texto como em `tests/e2e/eight-screens.ts:162-163`, um `navigator.getGamepads = () => window.__pads`.
2. Para conectar, disparar `new Event('gamepadconnected')` com `gamepad` definido por `Object.defineProperty`. O construtor de `GamepadEvent` exige um `Gamepad` real.
3. Roteiro: dois controles falsos entram na arena, escolhem personagem, ficam prontos com um celular emulado e mandam `move`; a sala mostra 3 vagas e `dropped.rate` fica em 0.
4. Desconectar e reconectar um controle retoma a mesma vaga.

**Manual.** Matriz curta com aparelhos reais: `id` lido, `mapping`, todos os botões, vibração, tempo até a primeira ação.

## Riscos

- ⚠️ A arena perde o foco (clique em outra janela, notificação) e os controles locais param. Mitigar com faixa «clique na arena para voltar» e soltar tudo, como `main.ts:370-374`.
- Laço preso ao desenho: com WebGL lento, a entrada atrasa. Usar laço próprio.
- HTTP na LAN pode bloquear a API em algum Chromium. Medir na P0.
- `mapping` vazio no Firefox Linux e em controles genéricos. Sem remapeamento, ficam fora.
- Steam, DS4Windows e ferramentas parecidas podem apresentar um DualSense como Xbox ([INFERÊNCIA], não testado). O rótulo fica errado, não a jogabilidade.
- Recarga da arena (deploy, código 1012) derruba as vagas locais. Guardar `seatToken` por sala e vaga no `sessionStorage` e retomar com `resume`.
- Muitos controles Bluetooth no mesmo adaptador: limite e latência `nm`.
- Marcas e símbolos de fabricante sem licença: usar desenho próprio.

## Fases

**P0. Cenário (a) completo no celular.** DoD:
- [ ] `mapping !== "standard"` não gera comando e mostra aviso (teste de unidade).
- [ ] Lobby por controle: cruz escolhe, ✕/A confirma, Options/Menu marca pronto.
- [ ] Magias nos botões 8 e 9, com seletor de alvo pela cruz (testes de unidade de `readPad` e do seletor).
- [ ] Só o primeiro controle do celular comanda a vaga.
- [ ] Rótulos por família na ajuda do controle.
- [ ] `npm run check` verde.
- [ ] Fixture com `id` reais de pelo menos: Android Chrome + DualSense Bluetooth, iOS Safari 16+ + Xbox Bluetooth, Chrome desktop + DualShock 4 USB.
- [ ] Resultado em HTTP da LAN anotado.

**P1. Cenário (b) com a opção A.** DoD:
- [ ] Módulo de vagas locais na arena anfitriã, reusando `input.ts`.
- [ ] Diff em `apps/server` e `packages/shared/src/net.ts` = 0 linhas.
- [ ] E2E com 2 controles falsos + 1 celular emulado: entram, jogam e terminam a partida; `dropped.rate` = 0.
- [ ] Reconexão do mesmo controle retoma a vaga (E2E).
- [ ] Recarga da arena retoma as vagas locais (E2E).
- [ ] Vibração no controle local com atuador falso (unidade).
- [ ] Partida real com 2 controles físicos no computador da arena, registrada.

**P2. Ajuste e alcance.** DoD:
- [ ] Remapeamento por controle e zona morta ajustável, salvos e testados.
- [ ] Analógico direito gira X.
- [ ] Opção segurar/alternar na queda suave.
- [ ] Troca manual de família.
- [ ] Matriz de pelo menos 2 Smart TVs ou consoles com resultado (funciona / não funciona / FPS medido).
- [ ] Experimento de `trigger-rumble` com conclusão escrita.

## Perguntas abertas

1. Vagas locais só na arena anfitriã, ou também em TV espectadora?
2. Nome da vaga local: «Controle 1…7» automático, ou teclado na tela?
3. Magia de sombra em View/Create e de luz em Options/Menu serve, ou prefere outra combinação?
4. Vibração do controle começa ligada ou desligada?
5. Quais controles e aparelhos temos para a matriz (DualShock 4, DualSense, Xbox One/Series; Android, iPhone, Windows, macOS, TV)?
6. O duelo (`apps/duel`) também precisa de controle, ou só as salas?
7. A P0 pode exigir HTTPS na LAN se o Chromium bloquear a API em HTTP?
