#!/usr/bin/env bash
set -euo pipefail

# Deploy Vault + full Prometheus/Loki/Promtail/Grafana observability stack into native k3s.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"

KUBECTL=(kubectl)
if command -v k3s >/dev/null 2>&1 && [[ -r /etc/rancher/k3s/k3s.yaml ]]; then
  export KUBECONFIG="${KUBECONFIG:-/etc/rancher/k3s/k3s.yaml}"
elif command -v k3s >/dev/null 2>&1; then
  KUBECTL=(sudo k3s kubectl)
fi

echo "==> Applying namespaces and configs..."
"${KUBECTL[@]}" apply -f "${ROOT_DIR}/k8s/base/00-namespaces.yaml"
"${KUBECTL[@]}" apply -f "${ROOT_DIR}/k8s/base/01-config.yaml"

if ! "${KUBECTL[@]}" -n vault get secret vault-secrets >/dev/null 2>&1 || \
   ! "${KUBECTL[@]}" -n vault get secret openbao-tls >/dev/null 2>&1; then
  echo "Error: Secrets 'vault-secrets' or 'openbao-tls' are missing in namespace 'vault'." >&2
  echo "Run: ${ROOT_DIR}/k8s/scripts/create-secrets.sh" >&2
  exit 1
fi

echo "==> Deploying data & security services (Redis + OpenBao)..."
"${KUBECTL[@]}" apply -f "${ROOT_DIR}/k8s/base/10-redis.yaml"
"${KUBECTL[@]}" apply -f "${ROOT_DIR}/k8s/base/11-openbao.yaml"

echo "==> Deploying Vault backend, frontend, ingress, and network policies..."
"${KUBECTL[@]}" apply -f "${ROOT_DIR}/k8s/base/20-backend.yaml"
"${KUBECTL[@]}" apply -f "${ROOT_DIR}/k8s/base/21-frontend.yaml"
"${KUBECTL[@]}" apply -f "${ROOT_DIR}/k8s/base/30-ingress.yaml"
"${KUBECTL[@]}" apply -f "${ROOT_DIR}/k8s/base/40-network-policies.yaml"

echo "==> Deploying monitoring stack (Prometheus + Blackbox, Loki + Promtail, Grafana)..."
"${KUBECTL[@]}" apply -f "${ROOT_DIR}/k8s/monitoring/"

echo "==> Waiting for infrastructure & monitoring rollouts..."
"${KUBECTL[@]}" -n vault rollout status statefulset/redis --timeout=120s
"${KUBECTL[@]}" -n vault rollout status statefulset/openbao --timeout=120s
"${KUBECTL[@]}" -n vault rollout status deployment/vault-frontend --timeout=120s
"${KUBECTL[@]}" -n monitoring rollout status deployment/prometheus --timeout=120s
"${KUBECTL[@]}" -n monitoring rollout status deployment/loki --timeout=120s
"${KUBECTL[@]}" -n monitoring rollout status deployment/grafana --timeout=120s

echo ""
echo "==> Current pod status:"
"${KUBECTL[@]}" get pods -n vault
"${KUBECTL[@]}" get pods -n monitoring

echo ""
echo "Next checks:"
echo "  1. If OpenBao is fresh/sealed, initialize & unseal it and update OPENBAO_TOKEN in vault-secrets."
echo "     See docs/DEPLOYMENT_K3S.md for exact commands."
echo "  2. Once OpenBao is unsealed and vault-secrets has OPENBAO_TOKEN + VAULT_PLATFORM_PINNED_KEYS_JSON:"
echo "     kubectl -n vault rollout status deployment/vault-backend"
echo "  3. Map vault.local & grafana.vault.local to 127.0.0.1 in /etc/hosts:"
echo "     App:     http://vault.local"
echo "     Grafana: http://grafana.vault.local  (default: admin / vault-admin-123)"
