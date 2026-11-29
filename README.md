# Septower — duelo no Wi-Fi

Uma tela para assistir, dois celulares para jogar. Empilhe peças sobre o pedestal: vence quem mantiver uma torre de 12 m estável por 3 segundos. Os dois jogadores recebem a mesma sequência de peças.

## Jogar

No computador que vai mostrar a arena, com Node.js 22 ou superior:

```sh
npm ci
npm start
```

1. Abra no computador o endereço **Arena** impresso no terminal. Pode mostrar essa tela na TV.
2. No navegador de **cada celular**, abra o mesmo endereço **Controles** exibido na arena. Use o IP do Wi-Fi do computador, não `localhost`. Os três aparelhos devem estar na mesma rede.
3. O primeiro celular recebe a vaga 1; o segundo, a vaga 2. A corrida começa automaticamente. Cada toque move, gira, guarda ou solta a peça da sua torre.
4. Se um controle desconectar, a corrida pausa. Ao voltar à página, ele ocupa a vaga livre e a corrida continua. As vagas não têm senha: qualquer aparelho da rede pode ocupar uma vaga livre. Se ambos saírem, a sala volta ao início. Após uma vitória, use a revanche na arena.

Se o celular não abrir a página, confira o IP e o Wi-Fi, desative dados móveis/VPN para testar e verifique se a rede permite comunicação entre os aparelhos (redes de convidados costumam isolá-los). Se o firewall perguntar, permita o Node apenas na rede privada. Sem CDN nem instalação nos celulares. Use apenas em LAN confiável; não encaminhe a porta no roteador.

`Ctrl+C` encerra o servidor. Para trocar a porta: `PORT=8090 npm start`. `npm run check` verifica tipos, regras do projeto e testes.

## Implementação

`apps/server` mantém uma partida `RACE`/`INTERN` com o Rapier de `packages/shared`. `apps/arena` desenha as poses em Canvas na vista frontal; `apps/controller` só transmite comandos por WebSocket. Este modo local tem exatamente duas vagas. Decisões do primeiro corte: [crítica do brief](docs/0001-critica-do-brief.md).
