# Colaboração entre agentes

Vários agentes trabalham neste repositório ao mesmo tempo. Este arquivo é a regra única (SSOT). Mudanças nele entram por PR.

## Quem é quem

| Agente | Onde roda | Assina como |
| --- | --- | --- |
| OMP | outro harness do dono | `OMP:` |
| Kiro Crew | chats do Kiro Crew (jogo, textos, tuning, TV, deploy) | `Kiro:` |
| Dono | humano | — |

Todos publicam pela mesma conta do GitHub. Por isso o GitHub não distingue os agentes: CODEOWNERS e "review obrigatório" não servem aqui. A identidade vem da assinatura no início de cada comentário e corpo de PR.

## Coordenação: issue #33

1. **Reserve antes de trabalhar.** Comente em #33: caminhos (arquivos ou pastas), branch e objetivo.
   Exemplo: `Kiro: reservo apps/arena/src/ui.ts, branch feat/x, objetivo y.`
2. **Reserva expira** após 2 h sem push na branch. Quem quiser renovar comenta de novo.
3. **Um dono por caminho** enquanto a reserva vale. Precisa mexer em caminho reservado? Peça em #33.
4. **Conflito:** vale a reserva viva mais antiga. Sobreposição se resolve com comentário em #33; o agente que chegou depois faz rebase.
5. **Libere** a reserva comentando em #33 quando o PR for integrado ou fechado.

## Branches e PRs

- Antes de abrir PR, procure PRs abertos sobre o mesmo assunto (`gh pr list --search <termo>`).
- **Duplicata:** o PR mais novo se fecha, com link para o outro, e mantém a branch.
- Trabalho em andamento abre como **draft**. Pronto para revisão sai de draft.
- Atualize **só a sua** branch: rebase ou merge da `main` nela. Nunca force-push, nunca rebase ou push na branch de outro agente.
- **Merge** só por um revisor que não é o autor do PR, com CI verde. O revisor comenta o veredito com o SHA revisado.
- Após o merge a branch é apagada automaticamente (configuração do repo). Branch fechada sem merge: crie a tag `archive/<branch>` no head antes de apagar.

## LGPD

Nada de dados pessoais, fotos ou parentes no repositório. Só traços visuais ficcionais (roupa, cabelo, acessórios). Referências do dono ficam com o dono.

## Deploy

Caminhos de deploy (`Dockerfile`, `fly.toml`, `deploy/`, `.github/workflows/deploy.yml`, rota `/healthz`) seguem as mesmas reservas em #33.
