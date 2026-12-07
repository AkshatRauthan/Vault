#!/usr/bin/env bash
set -euo pipefail

# One-stop from-scratch Vault k3s cluster setup:
#   1. Copies backend/.env -> backend/.env.k8s (if absent) so local dev .env stays untouched
#   2. Ensures /etc/hosts has vault.local & grafana.vault.local
#   3. Builds & imports minimal Alpine images into k3s containerd (unless --skip-build)
#   4. Populates initial secrets + OpenBao k3s TLS & deploys k8s/base + k8s/monitoring
#   5. Initializes/unseals OpenBao Raft, runs openbao:bootstrap on an isolated port-forward
#   6. Writes all 4 OpenBao credentials into backend/.env.k8s, refreshes vault-secrets,
#      and recreates/rolls vault-backend until healthy.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"
BASE_ENV="${ROOT_DIR}/backend/.env"
K8S_ENV="${VAULT_K8S_ENV_FILE:-${ROOT_DIR}/backend/.env.k8s}"

SKIP_BUILD=false
ALLOW_LOCAL_MONGO=false

for arg in "$@"; do
  case "${arg}" in
    --skip-build) SKIP_BUILD=true ;;
    --allow-local-mongo) ALLOW_LOCAL_MONGO=true ;;
    *) echo "Unknown argument: ${arg}" >&2; exit 1 ;;
  esac
done

KUBECTL=(kubectl)
if command -v k3s >/dev/null 2>&1 && [[ -r /etc/rancher/k3s/k3s.yaml ]]; then
  export KUBECONFIG="${KUBECONFIG:-/etc/rancher/k3s/k3s.yaml}"
elif command -v k3s >/dev/null 2>&1; then
  KUBECTL=(sudo k3s kubectl)
fi

for cmd in docker k3s openssl python3 pnpm; do
  if ! command -v "${cmd}" >/dev/null 2>&1; then
    echo "Error: required command '${cmd}' not found." >&2
    exit 1
  fi
done

if [[ ! -f "${BASE_ENV}" && ! -f "${K8S_ENV}" ]]; then
  echo "Error: ${BASE_ENV} not found. Create backend/.env from backend/.env.example first." >&2
  exit 1
fi

if [[ ! -f "${K8S_ENV}" ]]; then
  echo "==> Creating ${K8S_ENV} from ${BASE_ENV}..."
  cp "${BASE_ENV}" "${K8S_ENV}"
  chmod 600 "${K8S_ENV}"
fi

# Safely upsert KEY=VALUE into K8S_ENV without shell evaluation
set_env_val() {
  local key="$1"
  local val="$2"
  python3 - "$K8S_ENV" "$key" "$val" <<'PY'
import sys
path, key, val = sys.argv[1], sys.argv[2], sys.argv[3]
with open(path, "r", encoding="utf-8") as f:
    lines = f.read().splitlines()

# Quote single-line values safely if they contain spaces/JSON brackets
if any(c in val for c in (' ', '[', '{', '"')):
    rendered = f"{key}='{val}'"
else:
    rendered = f"{key}={val}"

updated = False
out = []
for line in lines:
    stripped = line.strip()
    if stripped and not stripped.startswith("#") and "=" in stripped and stripped.split("=", 1)[0].strip() == key:
        out.append(rendered)
        updated = True
    else:
        out.append(line)
if not updated:
    out.append(rendered)

with open(path, "w", encoding="utf-8") as f:
    f.write("\n".join(out) + "\n")
PY
  chmod 600 "${K8S_ENV}"
}

get_env_val() {
  local key="$1"
  python3 - "$K8S_ENV" "$key" <<'PY'
import sys
path, target = sys.argv[1], sys.argv[2]
val = ""
with open(path, "r", encoding="utf-8") as f:
    for raw in f:
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        if k.strip() != target:
            continue
        v = v.strip()
        if len(v) >= 2 and ((v[0] == '"' and v[-1] == '"') or (v[0] == "'" and v[-1] == "'")):
            v = v[1:-1]
        val = v
print(val, end="")
PY
}

# Ensure /etc/hosts entries exist
if ! grep -qE '\bvault\.local\b' /etc/hosts || ! grep -qE '\bgrafana\.vault\.local\b' /etc/hosts; then
  echo "==> Adding vault.local and grafana.vault.local to /etc/hosts..."
  echo "127.0.0.1 vault.local grafana.vault.local" | sudo tee -a /etc/hosts >/dev/null
fi

if [[ "${SKIP_BUILD}" != "true" ]]; then
  "${SCRIPT_DIR}/build-and-import.sh"
fi

SECRET_ARGS=()
[[ "${ALLOW_LOCAL_MONGO}" == "true" ]] && SECRET_ARGS+=(--allow-local-mongo)

VAULT_ENV_FILE="${K8S_ENV}" "${SCRIPT_DIR}/create-secrets.sh" "${SECRET_ARGS[@]}"
"${SCRIPT_DIR}/deploy.sh"

echo "==> Checking OpenBao initialization & seal status..."
BAO_STATUS_JSON="$("${KUBECTL[@]}" -n vault exec openbao-0 -- bao status -tls-skip-verify -format=json 2>/dev/null || true)"
if [[ -z "${BAO_STATUS_JSON}" ]]; then
  echo "Error: could not query openbao-0 status." >&2
  exit 1
fi

read -r BAO_INIT BAO_SEALED < <(python3 -c '
import json, sys
d = json.loads(sys.stdin.read())
print(str(d.get("initialized", False)).lower(), str(d.get("sealed", True)).lower())
' <<< "${BAO_STATUS_JSON}")

if [[ "${BAO_INIT}" == "false" ]]; then
  echo "==> Initializing fresh OpenBao Raft storage..."
  INIT_JSON="$("${KUBECTL[@]}" -n vault exec openbao-0 -- bao operator init -key-shares=1 -key-threshold=1 -tls-skip-verify -format=json)"
  UNSEAL_KEY="$(python3 -c 'import json,sys; print(json.loads(sys.stdin.read())["unseal_keys_b64"][0])' <<< "${INIT_JSON}")"
  ADMIN_TOKEN="$(python3 -c 'import json,sys; print(json.loads(sys.stdin.read())["root_token"])' <<< "${INIT_JSON}")"
  set_env_val "OPENBAO_UNSEAL_KEY" "${UNSEAL_KEY}"
  set_env_val "OPENBAO_ADMIN_TOKEN" "${ADMIN_TOKEN}"
  echo "    Saved OPENBAO_UNSEAL_KEY and OPENBAO_ADMIN_TOKEN to ${K8S_ENV}."
else
  UNSEAL_KEY="$(get_env_val OPENBAO_UNSEAL_KEY)"
  ADMIN_TOKEN="$(get_env_val OPENBAO_ADMIN_TOKEN)"
  if [[ -z "${UNSEAL_KEY}" || -z "${ADMIN_TOKEN}" ]]; then
    echo "Error: openbao-0 is already initialized, but OPENBAO_UNSEAL_KEY or OPENBAO_ADMIN_TOKEN is missing in ${K8S_ENV}." >&2
    exit 1
  fi
fi

# Re-check seal status and unseal if needed
BAO_STATUS_JSON="$("${KUBECTL[@]}" -n vault exec openbao-0 -- bao status -tls-skip-verify -format=json 2>/dev/null || true)"
BAO_SEALED="$(python3 -c 'import json,sys; txt=sys.stdin.read().strip(); print(str(json.loads(txt).get("sealed", True)).lower() if txt else "true")' <<< "${BAO_STATUS_JSON}")"
if [[ "${BAO_SEALED}" == "true" ]]; then
  echo "==> Unsealing OpenBao..."
  "${KUBECTL[@]}" -n vault exec openbao-0 -- bao operator unseal -tls-skip-verify "${UNSEAL_KEY}" >/dev/null
fi

TMP_DIR="$(mktemp -d)"
PF_PID=""
cleanup() {
  [[ -n "${PF_PID}" ]] && kill "${PF_PID}" >/dev/null 2>&1 || true
  rm -rf "${TMP_DIR}"
}
trap cleanup EXIT

"${KUBECTL[@]}" -n vault get secret openbao-tls -o jsonpath='{.data.ca\.crt}' | base64 -d > "${TMP_DIR}/ca.crt"

# Use port 18200 locally to avoid clashing with local Docker dev OpenBao on 8200
PF_PORT=18200
"${KUBECTL[@]}" -n vault port-forward svc/openbao "${PF_PORT}:8200" >/dev/null 2>&1 &
PF_PID=$!

for _ in $(seq 1 20); do
  if python3 -c "import socket; s=socket.create_connection(('127.0.0.1', ${PF_PORT}), 0.5); s.close()" 2>/dev/null; then
    break
  fi
  sleep 0.5
done

echo "==> Running OpenBao bootstrap against cluster OpenBao..."
BOOTSTRAP_OUT="$(
  cd "${ROOT_DIR}/backend" && \
  OPENBAO_ADDR="https://127.0.0.1:${PF_PORT}" \
  OPENBAO_CA_CERT_PATH="${TMP_DIR}/ca.crt" \
  OPENBAO_ADMIN_TOKEN="${ADMIN_TOKEN}" \
  pnpm openbao:bootstrap -- --issue-app-token
)"
echo "${BOOTSTRAP_OUT}"

NEW_APP_TOKEN="$(python3 -c '
import re, sys
txt = sys.stdin.read()
m = re.search(r"App token[^\n]*:\s*\n+\s*(s\.[A-Za-z0-9._-]+)", txt)
print(m.group(1) if m else "", end="")
' <<< "${BOOTSTRAP_OUT}")"

NEW_PINNED_KEYS="$(python3 -c '
import re, sys
txt = sys.stdin.read()
m = re.search(r"VAULT_PLATFORM_PINNED_KEYS_JSON=\x27([^\x27]+)\x27", txt)
print(m.group(1) if m else "", end="")
' <<< "${BOOTSTRAP_OUT}")"

if [[ -z "${NEW_APP_TOKEN}" || -z "${NEW_PINNED_KEYS}" ]]; then
  echo "Error: failed to parse OPENBAO_TOKEN or VAULT_PLATFORM_PINNED_KEYS_JSON from bootstrap output." >&2
  exit 1
fi

set_env_val "OPENBAO_TOKEN" "${NEW_APP_TOKEN}"
set_env_val "VAULT_PLATFORM_PINNED_KEYS_JSON" "${NEW_PINNED_KEYS}"
echo "==> Saved all OpenBao cluster credentials into ${K8S_ENV}."

echo "==> Updating vault-secrets from ${K8S_ENV} & recreating vault-backend..."
VAULT_ENV_FILE="${K8S_ENV}" "${SCRIPT_DIR}/create-secrets.sh" "${SECRET_ARGS[@]}"
"${KUBECTL[@]}" -n vault rollout restart deployment/vault-backend
"${KUBECTL[@]}" -n vault rollout status deployment/vault-backend --timeout=120s

echo ""
echo "==> Cluster Pods:"
"${KUBECTL[@]}" get pods -n vault
"${KUBECTL[@]}" get pods -n monitoring

echo ""
echo "==> Health Check (http://vault.local/api/health):"
curl -s http://vault.local/api/health || true
echo ""
echo "Vault App: http://vault.local"
echo "Grafana:   http://grafana.vault.local  (admin / vault-admin-123)"
