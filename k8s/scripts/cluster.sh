#!/usr/bin/env bash
set -euo pipefail

# Manage an already-provisioned Vault k3s cluster without deleting PVCs or secrets:
#   ./k8s/scripts/cluster.sh stop     -> scales Vault & monitoring workloads to 0
#   ./k8s/scripts/cluster.sh start    -> scales workloads up & auto-unseals OpenBao from backend/.env.k8s
#   ./k8s/scripts/cluster.sh status   -> prints pods, OpenBao seal state, and /api/health

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"
K8S_ENV="${VAULT_K8S_ENV_FILE:-${ROOT_DIR}/backend/.env.k8s}"

ACTION="${1:-status}"

KUBECTL=(kubectl)
if command -v k3s >/dev/null 2>&1 && [[ -r /etc/rancher/k3s/k3s.yaml ]]; then
  export KUBECONFIG="${KUBECONFIG:-/etc/rancher/k3s/k3s.yaml}"
elif command -v k3s >/dev/null 2>&1; then
  KUBECTL=(sudo k3s kubectl)
fi

read_unseal_key() {
  local key=""
  if [[ -f "${K8S_ENV}" ]]; then
    key="$(python3 - "$K8S_ENV" <<'PY'
import sys
val = ""
with open(sys.argv[1], "r", encoding="utf-8") as f:
    for raw in f:
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        if k.strip() != "OPENBAO_UNSEAL_KEY":
            continue
        v = v.strip()
        if len(v) >= 2 and ((v[0] == '"' and v[-1] == '"') or (v[0] == "'" and v[-1] == "'")):
            v = v[1:-1]
        val = v
print(val, end="")
PY
)"
  fi
  if [[ -z "${key}" ]]; then
    key="$("${KUBECTL[@]}" -n vault get secret vault-secrets -o jsonpath='{.data.OPENBAO_UNSEAL_KEY}' 2>/dev/null | base64 -d || true)"
  fi
  printf '%s' "${key}"
}

case "${ACTION}" in
  stop)
    echo "==> Stopping Vault application & monitoring workloads (PVCs & Secrets preserved)..."
    "${KUBECTL[@]}" -n vault scale deployment/vault-frontend deployment/vault-backend --replicas=0
    "${KUBECTL[@]}" -n vault scale statefulset/openbao statefulset/redis --replicas=0
    "${KUBECTL[@]}" -n monitoring scale deployment/grafana deployment/loki deployment/prometheus deployment/blackbox-exporter --replicas=0
    echo "==> Remaining pods:"
    "${KUBECTL[@]}" get pods -n vault
    "${KUBECTL[@]}" get pods -n monitoring
    echo "Cluster stopped cleanly."
    ;;

  start)
    echo "==> Starting data & crypto services (Redis + OpenBao)..."
    "${KUBECTL[@]}" -n vault scale statefulset/redis statefulset/openbao --replicas=1
    "${KUBECTL[@]}" -n vault rollout status statefulset/redis --timeout=120s
    "${KUBECTL[@]}" -n vault rollout status statefulset/openbao --timeout=120s

    BAO_STATUS_JSON="$("${KUBECTL[@]}" -n vault exec openbao-0 -- bao status -tls-skip-verify -format=json 2>/dev/null || true)"
    BAO_SEALED="$(python3 -c 'import json,sys; txt=sys.stdin.read().strip(); print(str(json.loads(txt).get("sealed", True)).lower() if txt else "true")' <<< "${BAO_STATUS_JSON}")"
    if [[ "${BAO_SEALED}" == "true" ]]; then
      UNSEAL_KEY="$(read_unseal_key)"
      if [[ -z "${UNSEAL_KEY}" ]]; then
        echo "Error: OpenBao is sealed and OPENBAO_UNSEAL_KEY was not found in ${K8S_ENV} or Secret/vault-secrets." >&2
        exit 1
      fi
      echo "==> Auto-unsealing OpenBao..."
      "${KUBECTL[@]}" -n vault exec openbao-0 -- bao operator unseal -tls-skip-verify "${UNSEAL_KEY}" >/dev/null
    fi

    echo "==> Starting Vault backend, frontend & monitoring stack..."
    "${KUBECTL[@]}" -n vault scale deployment/vault-backend deployment/vault-frontend --replicas=2
    "${KUBECTL[@]}" -n monitoring scale deployment/prometheus deployment/blackbox-exporter deployment/loki deployment/grafana --replicas=1
    "${KUBECTL[@]}" -n vault rollout restart deployment/vault-backend

    "${KUBECTL[@]}" -n vault rollout status deployment/vault-backend --timeout=120s
    "${KUBECTL[@]}" -n vault rollout status deployment/vault-frontend --timeout=120s
    "${KUBECTL[@]}" -n monitoring rollout status deployment/prometheus --timeout=120s
    "${KUBECTL[@]}" -n monitoring rollout status deployment/grafana --timeout=120s

    echo ""
    "${KUBECTL[@]}" get pods -n vault
    "${KUBECTL[@]}" get pods -n monitoring
    echo ""
    curl -s http://vault.local/api/health || true
    echo ""
    ;;

  status)
    echo "==> Pods (vault):"
    "${KUBECTL[@]}" get pods -n vault
    echo "==> Pods (monitoring):"
    "${KUBECTL[@]}" get pods -n monitoring
    echo "==> OpenBao Status:"
    "${KUBECTL[@]}" -n vault exec openbao-0 -- bao status -tls-skip-verify 2>/dev/null || echo "openbao-0 not running"
    echo "==> API Health:"
    curl -s http://vault.local/api/health || echo "unreachable"
    echo ""
    ;;

  *)
    echo "Usage: $0 {start|stop|status}" >&2
    exit 1
    ;;
esac
