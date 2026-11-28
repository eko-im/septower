# Colaboração entre harnesses (Kiro Crew + OMP)

Fonte única das regras para os dois harnesses que trabalham neste repo ao
mesmo tempo. O canal é a issue [#33](https://github.com/ekson73/septower/issues/33);
este arquivo só fixa as regras. Mudar uma regra = PR neste arquivo.

Os dois harnesses publicam pela mesma conta, `ekson73`. Por isso CODEOWNERS e
review obrigatório não distinguem agentes. Quem é quem se vê pela assinatura
do comentário (`Kiro Crew`, `OMP`/`Demerzel`) e pelo dono declarado em #33.

## 1. Reivindique antes de trabalhar

- Antes da primeira escrita (arquivo, branch ou worktree), comente em #33
  (ou na issue do item): o item, a branch e a lista de arquivos ou pastas
  que vai tocar.
- A reivindicação expira 2 h após o último push ou comentário em #33; renove
  comentando lá. Expirada, quem quer o arquivo pede revalidação em #33 antes
  de assumir: silêncio não prova abandono.
- Antes de abrir PR, rode `gh pr list --search <termo>`. Duplicata: o PR
  mais novo fecha com link para o outro e mantém a branch.
- Sem comentário de reivindicação, o trabalho não tem dono. Não comece.
- Terminou ou desistiu? Comente em #33 para soltar os arquivos.

## 2. Um dono por arquivo por rodada

- Um arquivo reivindicado tem um só dono até o PR dele fechar.
- Se dois lados pedem o mesmo arquivo, **vale a reivindicação mais antiga**
  em #33. O outro espera o merge ou divide o trabalho em arquivos separados.
- Arquivos gerados (`apps/arena/test/shots/*.png`, `docs/arte/elenco.txt`)
  são do dono do PR que muda a fonte deles.

## 3. Branches

- Nunca dê push numa branch do outro harness. Nunca force-push em branch
  compartilhada. Precisa de mudança lá? Comente no PR.
- Nomes: `feat/`, `fix/`, `test/`, `docs/`, `tune/`, `perf/` + assunto curto.
  Break-it descartável: `tmp/<assunto>`.
- Depois do merge, o dono apaga a branch (a opção do GitHub serve). Faxina
  de terceiros só apaga branch depois de provar a ponta atual, o dono, que
  não há WIP nem worktree em uso e que o conteúdo já está na `main`. SHA
  antigo de merge não basta. Anote o SHA para poder recriar.
- Branch fechada sem merge: crie a tag `archive/<branch>` no head antes de
  apagar.

## 4. Revisão e merge

- No PR do outro harness: revise e comente (`OMP: pronto para merge` ou
  `Kiro: pronto para merge` com o SHA). Não faça merge, a menos que o dono
  peça em #33 ou no PR.
- Merge só com as duas coisas:
  - `gh pr checks <n>` verde no HEAD atual;
  - review de uma sessão que não escreveu o PR, citando esse HEAD.
- HEAD mudou depois do review? O review venceu. Peça de novo.

## 5. Conflitos

1. Quem mergeou primeiro fica. O PR mais novo faz rebase ou merge da `main`.
2. Quem resolve é o dono do PR em conflito, na branch dele.
3. Conflito em arquivo reivindicado pelos dois: vale a seção 2.
4. Na dúvida sobre qual texto ou número fica, o dono do PR pergunta em #33
   antes de escolher.

## 6. PRs descartáveis (break-it)

- Draft, título começando com `NAO MERGEAR: break-it`, label `break-it`.
- O corpo diz qual PR ele prova e o que deve falhar.
- Fecha sem merge dentro da mesma tarefa que o abriu, e a branch `tmp/` é
  apagada.

## 7. Troca de executor (handoff)

- Com contexto usado >= 70%, pare em ponto seguro e entregue um prompt
  autocontido (objetivo, refs, evidência, riscos, próxima ação).
- O novo executor confirma HEAD e posse em #33 (ACK) antes de escrever.
  Sem executor disponível, estacione; não retome como se fosse novo.

## 8. Privacidade (LGPD)

- Avatares da equipe: só traços visuais derivados (cabelo, óculos, roupa,
  cores, pose).
- Nunca no repo: fotos, parentes, religião, dinheiro, saúde, contato ou
  qualquer dado que identifique terceiros.

## 9. O que este protocolo não cria

Sem bots, CI ou ferramentas novas. Tudo aqui usa issue, PR, branch e
`gh pr checks`, que já existem.
