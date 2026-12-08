#!/usr/bin/env bash
# #77: espera a producao ficar sem partida em curso antes de trocar a maquina.
# Uso: wait-idle.sh BASE_URL MAX_MINUTES. Sai 0 com live=0 ou sem resposta 200 (nada a proteger); sai 1 se o limite passar com partida em curso.
set -euo pipefail
base="${1:?base url}"
max_min="${2:-45}"
deadline=$(( $(date +%s) + max_min * 60 ))
while :; do
  # Maquina parada (auto_stop) acorda com este pedido; por isso as tentativas.
  code=$(curl -sS -o /tmp/matches.json -w '%{http_code}' --max-time 20 --retry 6 --retry-delay 5 --retry-all-errors "$base/healthz/matches" 2>/dev/null || true)
  # Sem resposta util (versao anterior ao #77 da 404; producao fora do ar nao tem partida a proteger): segue.
  if [ "${code:-000}" != 200 ]; then
    echo "::notice::/healthz/matches respondeu HTTP ${code:-000}; nada a esperar, segue o deploy"
    exit 0
  fi
  live=$(jq -r '.live // empty' /tmp/matches.json 2>/dev/null || true)
  if [ "$live" = 0 ]; then
    echo "sem partida em curso; segue o deploy"
    exit 0
  fi
  if [ "$(date +%s)" -ge "$deadline" ]; then
    echo "::error::ainda ha partida em curso (live=${live:-?}) depois de ${max_min} min; deploy nao feito. Rode de novo por workflow_dispatch (force=true publica mesmo assim)."
    exit 1
  fi
  echo "esperando: live=${live:-?}"
  sleep 20
done
