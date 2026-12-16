# 0005 — Campo virtual para o aceite do #42

Rascunho em andamento no PR `test/campo-virtual`: a tabela de opções e a recomendação final entram nos próximos commits.

## O que o campo virtual faz

`npm run campo:virtual` abre a arena, fotografa o QR, decodifica o link a partir dos pixels e abre esse link em dois celulares emulados (WebKit com perfil de iPhone e Chromium com perfil de Android, cada um com armazenamento próprio). Os dois escolhem personagem, jogam uma rodada com toques nos botões da tela e o script grava screenshots e um veredito em JSON.

## O que ele não prova

Toque físico, câmera lendo o QR, hardware de celular real e Wi-Fi de verdade continuam fora. Esses pontos do #42 só fecham com aparelhos reais.
