# 0001 - Critica do brief e decisoes do primeiro corte

Status: aceito para o corte 1 (2026-11-27). Nome `septower` e provisorio.

## Fatos medidos na fonte (npm registry, 2026-11-27)

| Premissa do brief | Medido | Decisao |
| --- | --- | --- |
| Babylon.js 8 | `@babylonjs/core` 9.38.0 | usar 9.x |
| `@dimforge/rapier3d-compat` deterministico | existe `@dimforge/rapier3d-deterministic-compat` 0.21.0; o `-compat` comum nao garante bits iguais entre maquinas | usar o build deterministico |
| pnpm | ausente no host, sem corepack | npm workspaces (zero dependencia extra) |
| `gh` + org `ekson73` | `gh` ausente neste host; `ekson73` e conta de usuario, nao org | publicar fica para depois, ver abaixo |
| skill `forge` | `forge` e agente do multi-agent-os, nao skill | usar `agentic-tool-forge`/agente `forge` quando for o caso |

## Criticas aplicadas

1. **MCDA e theater.** As notas (9,8; 8,6...) foram escritas a mao, sem medicao. A escolha de TypeScript continua certa, mas por fatos: um so codigo para arena, controle e servidor; geracao 100% por texto; Rapier WASM roda igual no servidor e no teste.
2. **WebRTC e over-eng no corte 1.** Em LAN, WebSocket binario fica abaixo de 10 ms. WebRTC entra so se a medicao mostrar perda/cabeca-de-fila.
3. **Fisica so no servidor.** A arena e o controle so desenham snapshots (`Match.view`). Isso remove a duplicacao de fisica que o brief temia.
4. **"7 torres em 120 Hz" num processo Node** cabe: o teste de 600 ticks de 1 vaga roda em milissegundos; benchmark de 7 vagas entra no corte 2.
5. **Arco de 15 graus e visual.** Na simulacao os pedestais ficam a 14 m em linha reta; a arena aplica o arco.
6. **Vento.** Forca = constante x numero de cubos. E aproximacao da area exposta, declarada como tal.
7. **Honestidade do elenco.** `roster.ts` marca `implemented` por efeito. Um teste falha se um efeito marcado nao tiver teste. Hoje: 9 de 30 efeitos.
8. **Anti-theater automatizado** com prova de mutacao (sonda `TODO` -> exit 1; remover efeitos de 3 personagens -> 3 testes vermelhos).

## Risco que nao e tecnico

O jogo usa nomes reais de pessoas e satiriza a empresa cliente. Repositorio **publico** com isso e decisao do dono, nao do agente. Fica local ate a decisao.
