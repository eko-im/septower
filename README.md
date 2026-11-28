# septower (nome provisorio)

Jogo de empilhamento fisico 3D: 1 tela de arena + ate 7 celulares como controle.

## Estado (corte 2)

- `packages/shared`: simulacao autoritativa (Rapier deterministico, 120 Hz), pecas, elenco, regras, protocolo,
  contrato de snapshot (`view.ts`) e mensagens de rede (`net.ts`, exportado como `@septower/shared/net`, sem Rapier).
- `apps/server`: Node 22 + `ws`. Salas, lobby, vagas, reconnect, bots e o laco de fisica. Unico lugar onde a fisica roda.
- `apps/arena` e `apps/controller`: esqueletos Vite que conectam em `/ws` e mostram o estado em texto (3D e telas no round 3).

## Rodar

```bash
npm install
npm start          # build das 2 paginas + servidor na porta 8080
npm run check      # typecheck + anti-theater + testes
npm run build      # so o build Vite (arena e controle)
npm run bench      # p99 de Match.step() com 7 vagas (BENCH_SECONDS=30)
```

Um porto so (padrao `8080`, mude com `PORT`):

| Caminho | O que e |
| --- | --- |
| `/arena/` | tela da TV (cria a sala; `?room=ABCD` assiste como espectadora) |
| `/play/` | controle do celular (`?room=ABCD` ja preenche a sala) |
| `/ws` | WebSocket do jogo |

Ambiente:

| Variavel | Uso |
| --- | --- |
| `PORT` | porta HTTP + WebSocket (padrao 8080) |
| `HOST` | interface (padrao `0.0.0.0`) |
| `PUBLIC_URL` | base do link/QR que o celular abre, ex. `https://sala.exemplo`. Sem ela, o servidor usa o primeiro IPv4 da LAN. |
| `SEPTOWER_DEV_GOAL_HEIGHT` | so dev/E2E: meta de altura (m) baixa para a partida acabar rapido; precisa ser numero > 0 (senao o servidor nao sobe) |

O celular precisa alcancar o servidor. Num EC2 o IPv4 da "LAN" e privado da AWS: rode o servidor numa maquina da sala
ou exponha por um tunel e passe o endereco publico em `PUBLIC_URL`.

O servidor roda TypeScript direto com `tsx`: o pacote `shared` exporta `.ts`, e um build `tsc` exigiria compilar o
`shared` tambem. Para producao, um build `tsc`/bundle fica para quando houver deploy.

## Fases da sala

`lobby -> playing -> results -> lobby`. A arena que cria a sala e a anfitria (config, start, jogar de novo); se ela sai,
a primeira espectadora assume. O celular entra no lobby, escolhe personagem (distinto) e fica pronto. No start, vagas
vazias viram bots (`config.bots`). O celular guarda a `seatToken` e, ao reconectar, volta para a mesma vaga.

Decisoes e criticas: `docs/0001-critica-do-brief.md`.
