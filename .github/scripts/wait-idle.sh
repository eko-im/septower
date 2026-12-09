#!/usr/bin/env bash
# #77: espera a producao ficar sem partida em curso antes de trocar a maquina.
# Uso: wait-idle.sh BASE_URL MAX_MINUTES. Sai 0 com live=0, 404/401 (servidor antigo), sem conexao ou 6 erros 5xx/429 seguidos (fora do ar);
# sai 1 se o limite passar com partida em curso.
set -euo pipefail
base="${1:?base url}"
max_min="${2:-45}"
deadline=$(( $(date +%s) + max_min * 60 ))
bad=0
while :; do
  # Maquina parada (auto_stop) acorda com este pedido; por isso as tentativas.
  code=$(curl -sS -o /tmp/matches.json -w '%{http_code}' --max-time 20 --retry 6 --retry-delay 5 --retry-all-errors "$base/healthz/matches" 2>/dev/null || true)
  # 404/401 = versao anterior ao #77 (sem a rota; com a chave do time a rota desconhecida cai no portao e da 401).
  # A versao nova serve a rota antes do portao (teste em access-gate.test.ts), entao 401 so vem da anterior.
  # 000 = producao fora do ar (nada a proteger). Nos tres casos, segue.
  if [ "${code:-000}" = 404 ] || [ "${code:-000}" = 401 ] || [ "${code:-000}" = 000 ]; then
    echo "::warning::/healthz/matches respondeu HTTP ${code:-000} (versao anterior ao #77 ou fora do ar); segue o deploy sem esperar"
    exit 0
  fi
  # 5xx/429 seguidos (maquina em crash loop atras do proxy do Fly): depois de 6 seguidos, segue para o hotfix poder sair.
  case "${code:-000}" in 5??|429) bad=$((bad + 1)) ;; *) bad=0 ;; esac
  if [ "$bad" -ge 6 ]; then
    echo "::warning::/healthz/matches respondeu HTTP ${code:-000} 6 vezes seguidas; producao sem resposta util, segue o deploy"
    exit 0
  fi
  live=""
  [ "${code:-000}" = 200 ] && live=$(jq -r '.live // empty' /tmp/matches.json 2>/dev/null || true)
  if [ "$live" = 0 ]; then
    echo "sem partida em curso; segue o deploy"
    exit 0
  fi
  if [ "$(date +%s)" -ge "$deadline" ]; then
    echo "::error::sem confirmar producao livre (HTTP ${code:-000}, live=${live:-?}) depois de ${max_min} min; deploy nao feito. Rode de novo por workflow_dispatch (force=true publica mesmo assim)."
    exit 1
  fi
  echo "esperando: HTTP ${code:-000}, live=${live:-?}"
  sleep 20
done
