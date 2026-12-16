# 0002 - Regras de magia e definicoes dos efeitos mecanicos

Status: aceito (2026-11-28). Secoes 1 e 2 no codigo desde o round 2; secoes 3 a 7 no codigo desde o round 3.

O servidor valida `target` no comando de magia; o cliente só escolhe entre os alvos anunciados.

## 1. `implemented` virou `{ sim, ui }`

- `sim: true` so quando o efeito muda fisica, controle ou estado do `Match` e existe teste que falha sem ele (prova de mutacao no PR).
- `ui: true` só quando um cliente desenha o efeito. O teste de honestidade do elenco e as provas da arena verificam o contrato em `packages/shared/test/sim.test.ts` e `apps/arena/test/roster-ui.test.ts`.
- O corte do round 3 deixou o Copiloto Heurístico de fora. A decisão da seção 5 o inclui sem uma busca por tick.

## 2. Definicoes dos efeitos mecanicos (round 2)

Numeros em `packages/shared/src/roster.ts` (SSOT). Tudo e funcao do estado do Rapier deterministico, sem relogio nem sorteio.

| Efeito | Definicao | Numeros |
| --- | --- | --- |
| Brisa, Gestao de Crise | **Inclinacao da torre** = media, ponderada pela massa, do angulo entre o eixo y local de cada corpo pousado e a vertical (`Match.towerTilt`). Acima do limite: amortecimento linear e angular em todos os corpos pousados da vaga. | > 12 graus, 2 s, recarga 12 s contada da ativacao, amortecimento 2 / 6 |
| Ivo, Snap to Grid | **Pouso alinhado** = o deslocamento x e z da peca ate o corpo que a apoia fica a no maximo 0,05 m de um multiplo de 0,5 m. Apoio = 1o colisor logo abaixo de uma celula da peca, na ordem das celulas; sem apoio conta alinhado. Alinhado: atrito x1,4. | folga 0,05 m |
| Ivo, Fora da Grade | Pouso torto: pulsos laterais em x, sinal alternado, em todos os corpos pousados da vaga. | 2 s, pulso a cada 15 ticks, 0,3 m/s por pulso |
| Otto, Versatilidade | Abaixo de metade da meta (6 m sem meta): massa x1,2 no pouso. Torre a partir de metade da meta: espera entre mover/girar / 1,2. | 8 ticks -> 7 ticks |
| Hugo, Revisão de ADR | As peças 10, 20, 30... ignoram a queda rápida nos primeiros 0,5 s depois de nascer. O comando é descartado, não adiado. | a cada 10, 0,5 s |
| Bento, Terminal de Bolso | So flag: `json-terminal` sempre ligada na vaga dele. | `ticksLeft = -1` |
| Ciro, Raio-X de Qualidade | So flag: na vaga do Ciro, `stress:<idDoCorpo>` para cada corpo pousado de qualquer torre com velocidade angular acima do limite. A marca dura 0,5 s depois do ultimo tick acima do limite. | 1,5 rad/s, 0,5 s |

Por que nao o vetor pedestal -> centro de massa (sugestao do review #19): uma unica peca pousada de lado no pedestal ja daria 50 graus ou mais sem a torre estar caindo. O angulo dos corpos so cresce quando os blocos giram de verdade.

Por que relativo ao apoio (Ivo): a peca ativa so anda em passos de 0,5 m a partir do centro do pedestal. Medido contra a grade do mundo ela pousaria sempre alinhada, e a deficiencia nunca dispararia. Contra o apoio, o desalinho aparece quando o bloco de baixo escorregou (vento, empurrao, queda).

Flags no snapshot (`SeatSnapshot.effects`, `{ id, ticksLeft }`): `crisis` (Brisa), `pixel-tremor` (Ivo), `adr-review` (Hugo, na peca travada), `json-terminal`, `stress:<id>`. `ticksLeft = -1` quer dizer permanente.

## 3. Economia de magia (round 3)

- **Carga**: cada vaga ganha 1 carga a cada 8 pecas pousadas (peca que cai no abismo nao conta). Maximo 1 carga guardada.
- **Uso**: 1 carga = 1 supremo. Ao usar, o jogador escolhe a metade: `light` ou `dark`.
- **Recarga**: depois do uso, 20 s em que pousos nao contam para a proxima carga.
- **Comando**: `{ t: 'magic', side: 'light' | 'dark', target?: number }`.
- **Alvo valido** (so `dark`): inteiro 0..6 (`parseCommand`, fronteira), e no `Match`: vaga existente, diferente de quem lanca, nao eliminada e nao finalizada. Alvo invalido = comando descartado, carga mantida. Isto fecha o review #14.
- Vaga eliminada ou finalizada nao ganha nem usa carga.

Contrato com os clientes (review r3 #2-#4, #6-#8; tipos em `view.ts`, `protocol.ts`, `net.ts`):

- `SeatSnapshot.magic = { charge, progress, cooldownTicks, shield }`.
- `MatchSnapshot.events`: `cast`, `hit`, `blocked` (escudo), `land`, `lost`, `charge`, desde o ultimo snapshot.
- `EFFECT_IDS` e `EffectId`: lista fechada de flags; `effectBase('stress:12') === 'stress'`.
- `BodySnapshot.snap = true` no snapshot de um teleporte (o cliente nao interpola).
- Peca nova `NFR8` (cubo 2x2x2).
- Celular: `self.seat.targets` (alvos dark validos agora); alvo fora da lista volta erro `bad_target`.
- Fixture com 7 vagas e todos os ids: `@septower/shared/fixtures/snapshot-7.json`.

## 4. Light e dark por supremo

`light` = a metade que ajuda a propria torre. `dark` = a metade que atrapalha o alvo.

| Personagem | light (propria torre) | dark (alvo) | Simplificacao |
| --- | --- | --- | --- |
| Dorval | - (so dark) | proxima peca do alvo vira `MEGA6` | "monolito estrela" = `MEGA6`; sem forma nova |
| Brisa | solda os 3 ultimos blocos pousados (junta fixa no Rapier) | trava a rotacao do alvo por 4 s | "2 lideres" vira o alvo escolhido |
| Tavio | zera velocidade e alinha a z=0 o bloco pousado mais inclinado | flag `fake-preview` 6 s no alvo (so desenho) | - |
| Hugo | proxima peca vira `I` (viga plana) | proxima peca do alvo vira cubo 2x2x2 (8 cubos) | NFR = forma nova em `pieces.ts` |
| Ivo | realinha x dos 2 blocos do topo a grade do apoio | flag `low-contrast` 6 s no alvo (so desenho) | - |
| Zeno | a peca ativa atravessa a lateral do pedestal por 1 s sem cair (sem colisao lateral) | impulso lateral de 2 m/s no bloco do topo do alvo | - |
| Bento | ROLLBACK simples (secao 5) | congela inputs do alvo 1,5 s; 1 s no 3D (Staff, Sexta 18h) (`lockedTicks`) | - |
| Otto | ponte: viga `I` fixa sobre o topo, centrada no pedestal por 4 s | flag `cors` 2 s: inputs do alvo descartados nos ticks pares | sem sorteio |
| Dimas | linha-guia de queda 8 s (flag `laser`) | flag `status-modal` 1,2 s (CA-05: 3 s travava a peça inteira na Sexta 18h): inputs do alvo descartados | modal = trava de input |
| Ciro | Quality Gate: proximos 3 blocos perdidos nao contam | proxima peca do alvo pousa com atrito 0,1 (gelatina) | "no lider" vira o alvo escolhido |

## 5. Cortes e versoes simples (review #18)

- **ROLLBACK 3 s (Bento)**: sem `world.takeSnapshot()`. Versao simples: o sim guarda 3 s de pose (posicao e giro) dos corpos pousados do Bento; o supremo teleporta os corpos que ainda existem para a pose de 3 s atras, com velocidade zero. Bloco perdido nao volta e vida nao volta.
- **Copiloto Heurístico (Tavio passivo, #28)**: quando Tavio recebe uma peça, inclusive por Hold, o servidor usa o mesmo avaliador de encaixe do bot para sugerir coluna, altura e orientação. A arena desenha essa sombra, sem criar corpo físico, mover a peça ou executar o comando pelo jogador. É a recomendação para o tabuleiro no momento da troca, não uma promessa de que uma torre em movimento continuará naquele lugar. Não há raycast nem busca de encaixe a cada quadro ou tick.
- **Armadilhas (Dimas passivo)**: armadilhas nao existem e nao entram. Troca: **Mitigacao de Risco** = 1 escudo por partida que anula a primeira magia `dark` recebida.
- **Juntas (soldar, ponte)**: so as duas da tabela acima. Gelatina vira atrito baixo, nao corpo mole.

## 6. Magia dark recebida

Um evento por vaga: `darkReceived(tick, from)`, gravado quando uma magia `dark` valida tem esta vaga como alvo e nao foi anulada por escudo. Light nunca conta.

- **Zeno, Cumulative Layout Shift**: no evento, a peca ativa pula 0,5 m em +x; se nao couber, em -x; se nao couber, nao pula.
- **Brisa, Context Switching**: dois eventos com menos de 8 s (960 ticks) entre eles invertem `dx` dos comandos de mover dela por 2 s.

## 7. Como ficou no codigo (round 3)

Numeros em `roster.ts` (`SUPREME`, `contextSwitch`, `layoutShift`, `shields`) e `rules.ts` (`MAGIC`). Testes em `packages/shared/test/magic.test.ts`.

- Comando invalido nao gasta carga: sem carga, travado (`lockedTicks`, `status-modal`), `cors`, alvo fora de `targetsOf`, Dorval light. Dois comandos no mesmo tick: so o 1o passa.
- `light` ignora `target`. Um light sem efeito (ex.: Tavio sem bloco pousado) gasta a carga.
- `cors`: inputs descartados nos ticks pares e toda magia descartada.
- Brisa light: juntas fixas entre os 3 ultimos pousados, para sempre. Risco medido: um par soldado que tomba na borda do pedestal pode estourar no solver (velocidade de 100+ m/s). Rever se aparecer no playtest.
- Zeno light (`z-index`, 1 s): a peca para no ar e anda de lado atravessando blocos. Se terminar dentro de um bloco, volta a ultima posicao livre.
- Otto light (`bridge`, 4 s): viga `I` fixa sobre o topo, centrada no pedestal (não mede colunas). Vai em `bodies` do snapshot.
- Dimas: o escudo anula sem contar como magia recebida (evento `blocked`).
- Teleportes (Tavio, Ivo, Bento, CLS, volta do z-index) saem com `snap: true` no proximo snapshot.
- Placar: `ResultRow.magicCast` e `magicTaken`. Bots do servidor usam magia (`botTurn` em `apps/server/src/room.ts`).
- Medido (7 bots, 120 s, `apps/server/test/balance.test.ts`): p99 do tick ~0,7-1,2 ms; input travado por vaga 0-4,6%; historico do ROLLBACK no maximo 360 entradas.

## 8. Jonas (infra) e Yara (arquiteta)

Numeros em `roster.ts` (`cableTie`, `maintAlert`, `landFrictionMul`, `hardDropMul`, `SUPREME.jonas`, `SUPREME.yara`). Testes em `packages/shared/test/roster-jonas-yara.test.ts`. Nenhum id novo em `EFFECT_IDS`: a arena desenha pelos eventos `land`, `cast`, `hit`, pelo `snap` e pela queda da peca ativa (`apps/arena/src/cues.ts`).

| Efeito | Definicao | Numeros |
| --- | --- | --- |
| Jonas, Abracadeira Certeira | Pouso numero 4, 8, 12... da vaga: aquele bloco ganha amortecimento linear e angular. | a cada 4 pousos, 1,5 s, 2 / 6 |
| Jonas, Organizacao de Cabos (light) | Amortecimento em todos os blocos pousados da vaga. | 3 s, 2 / 6 |
| Jonas, Organizacao de Cabos (dark) | A peca ativa do alvo vai para x = centro do pedestal, z = 0, se couber; senao nada. Sai com `snap`. | - |
| Jonas, Chamado Urgente | Pouso numero 10, 20, 30...: `lockedTicks` da vaga. | a cada 10 pousos, 0,8 s |
| Yara, Calculo Estrutural | Atrito do bloco no pouso x1,25 (soma com o episodio e o Ivo). | x1,25 |
| Yara, Planta Aprovada (light) | +1 escudo, maximo 1. O escudo e o mesmo do Dimas. | max 1 |
| Yara, Planta Aprovada (dark) | Proxima peca do alvo vira `S` (forcedNext). | `S` |
| Yara, Acabamento Impecavel | Velocidade do hard drop x0,7. | 30 -> 21 m/s |

Medido (`apps/server/test/balance.test.ts`, 7 bots, 120 s, mesa com Jonas e Yara): p99 do tick ~0,7 ms; Jonas 9,6% do tempo com input travado (bots pousam ~1 peca/s; com 1 s / 7 pousos dava 15%).
