# septower (nome provisorio)

Jogo de empilhamento fisico 3D: 1 tela de arena + ate 7 celulares como controle.

## Estado (corte 1)

- `packages/shared`: simulacao autoritativa (Rapier deterministico, 120 Hz), pecas, elenco, regras, protocolo.
- `apps/*`: ainda vazios (servidor, arena, controle sao os proximos cortes).

## Rodar

```bash
npm install
npm run check   # typecheck + anti-theater + testes
```

Decisoes e criticas: `docs/0001-critica-do-brief.md`.
