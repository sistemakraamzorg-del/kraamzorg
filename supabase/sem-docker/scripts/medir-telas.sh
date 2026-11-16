#!/usr/bin/env bash
# R6c, ação 52: mede as consultas das telas mais usadas no Postgres local, com
# volume sintético e o papel certo (ver carga/volume-sintetico.sql e
# carga/medir-telas.sql). Recria o banco, carrega o volume e mede.
#
# Uso (banco local no ar, scripts/iniciar.sh):
#   supabase/sem-docker/scripts/medir-telas.sh                 # 300 famílias, tempos
#   ESCALA=10 supabase/sem-docker/scripts/medir-telas.sh       # 3.000 famílias
#   MODO=plano SO=30 supabase/sem-docker/scripts/medir-telas.sh 2> plano.txt   # planos (auto_explain)
#   RODADA=depois N=9 supabase/sem-docker/scripts/medir-telas.sh
#
# Só no banco local sem Docker, com dado sintético. Nunca em hml nem produção.
# Os tempos absolutos não valem para o Supabase (outro hardware e outra rede):
# valem para comparar antes e depois no mesmo computador.
set -euo pipefail
source "$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/_comum.sh"

ESCALA="${ESCALA:-1}"
MODO="${MODO:-tempo}"
N="${N:-7}"
RODADA="${RODADA:-agora}"
SO="${SO:-0}"

"$SCRIPT_DIR/resetar.sh" >/dev/null
# O harness do pgTAP cria testes.autenticar (papel e AAL como o PostgREST).
psql_pg "$DB_NAME" -q -f "$REPO_ROOT/supabase/tests/000_harness.sql" >/dev/null 2>&1 || true
psql_pg "$DB_NAME" -q -v escala="$ESCALA" -f "$SEM_DOCKER_DIR/carga/volume-sintetico.sql" >/dev/null
psql_pg "$DB_NAME" -v modo="$MODO" -v n="$N" -v rodada="$RODADA" -v so="$SO" -f "$SEM_DOCKER_DIR/carga/medir-telas.sql"
