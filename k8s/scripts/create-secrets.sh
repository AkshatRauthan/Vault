#!/usr/bin/env bash
set -euo pipefail

# Populate Kubernetes Secrets (`vault-secrets` and `openbao-tls`) in namespace `vault`.
# Reads runtime credentials from backend/.env (Atlas MONGO_URI, CSRF/session/Supabase/OpenBao secrets)
# and mints a cluster-scoped OpenBao TLS server certificate using backend/.docker/openbao/pki CA if available.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"

ENV_FILE="${VAULT_ENV_FILE:-${ROOT_DIR}/backend/.env}"
PKI_DIR="${VAULT_PKI_DIR:-${ROOT_DIR}/backend/.docker/openbao/pki}"
ALLOW_LOCAL_MONGO=false

for arg in "$@"; do
  case "${arg}" in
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

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "Error: ${ENV_FILE} not found. Create it from backend/.env.example first." >&2
  exit 1
fi

TMP_DIR="$(mktemp -d)"
trap 'rm -rf "${TMP_DIR}"' EXIT

# Parse key=value pairs safely from .env without executing arbitrary shell code.
read_env_val() {
  local key="$1"
  python3 - "$ENV_FILE" "$key" <<'PY'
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

MONGO_URI="$(read_env_val MONGO_URI)"
if [[ -z "${MONGO_URI}" ]]; then
  echo "Error: MONGO_URI is empty in ${ENV_FILE}." >&2
  exit 1
fi
if [[ "${ALLOW_LOCAL_MONGO}" != "true" ]] && [[ "${MONGO_URI}" =~ (127\.0\.0\.1|localhost) ]]; then
  echo "Error: MONGO_URI points to localhost/127.0.0.1. Set your MongoDB Atlas URI in ${ENV_FILE} (or pass --allow-local-mongo)." >&2
  exit 1
fi

CSRF_TOKEN_SECRET="$(read_env_val CSRF_TOKEN_SECRET)"
SESSION_COOKIE_SECRET="$(read_env_val SESSION_COOKIE_SECRET)"
OPENBAO_TOKEN="$(read_env_val OPENBAO_TOKEN)"
OPENBAO_UNSEAL_KEY="$(read_env_val OPENBAO_UNSEAL_KEY)"
OPENBAO_ADMIN_TOKEN="$(read_env_val OPENBAO_ADMIN_TOKEN)"
VAULT_PLATFORM_PINNED_KEYS_JSON="$(read_env_val VAULT_PLATFORM_PINNED_KEYS_JSON)"
SUPABASE_URL="$(read_env_val SUPABASE_URL)"
SUPABASE_SERVICE_ROLE_KEY="$(read_env_val SUPABASE_SERVICE_ROLE_KEY)"
SMTP_HOST="$(read_env_val SMTP_HOST)"
SMTP_PORT="$(read_env_val SMTP_PORT)"
SMTP_USER="$(read_env_val SMTP_USER)"
SMTP_PASS="$(read_env_val SMTP_PASS)"

[[ -z "${VAULT_PLATFORM_PINNED_KEYS_JSON}" ]] && VAULT_PLATFORM_PINNED_KEYS_JSON="[]"
[[ -z "${SMTP_PORT}" ]] && SMTP_PORT="587"

echo "==> Ensuring namespace vault exists..."
"${KUBECTL[@]}" apply -f "${ROOT_DIR}/k8s/base/00-namespaces.yaml"

echo "==> Creating/updating vault-secrets in namespace vault..."
"${KUBECTL[@]}" -n vault create secret generic vault-secrets \
  --from-literal="MONGO_URI=${MONGO_URI}" \
  --from-literal="CSRF_TOKEN_SECRET=${CSRF_TOKEN_SECRET}" \
  --from-literal="SESSION_COOKIE_SECRET=${SESSION_COOKIE_SECRET}" \
  --from-literal="OPENBAO_TOKEN=${OPENBAO_TOKEN}" \
  --from-literal="OPENBAO_UNSEAL_KEY=${OPENBAO_UNSEAL_KEY}" \
  --from-literal="OPENBAO_ADMIN_TOKEN=${OPENBAO_ADMIN_TOKEN}" \
  --from-literal="VAULT_PLATFORM_PINNED_KEYS_JSON=${VAULT_PLATFORM_PINNED_KEYS_JSON}" \
  --from-literal="SUPABASE_URL=${SUPABASE_URL}" \
  --from-literal="SUPABASE_SERVICE_ROLE_KEY=${SUPABASE_SERVICE_ROLE_KEY}" \
  --from-literal="SMTP_HOST=${SMTP_HOST}" \
  --from-literal="SMTP_PORT=${SMTP_PORT}" \
  --from-literal="SMTP_USER=${SMTP_USER}" \
  --from-literal="SMTP_PASS=${SMTP_PASS}" \
  --dry-run=client -o yaml | "${KUBECTL[@]}" apply -f -

echo "==> Preparing OpenBao k3s TLS certificate with cluster DNS SANs..."
cat > "${TMP_DIR}/openssl.cnf" <<'EOF'
[req]
default_bits = 2048
prompt = no
default_md = sha256
req_extensions = req_ext
distinguished_name = dn

[dn]
CN = openbao.vault.svc.cluster.local

[req_ext]
subjectAltName = @alt_names
keyUsage = digitalSignature, keyEncipherment
extendedKeyUsage = serverAuth

[alt_names]
DNS.1 = openbao
DNS.2 = openbao.vault
DNS.3 = openbao.vault.svc
DNS.4 = openbao.vault.svc.cluster.local
DNS.5 = openbao-0.openbao.vault.svc.cluster.local
DNS.6 = localhost
IP.1 = 127.0.0.1
EOF

openssl genrsa -out "${TMP_DIR}/server.key" 2048 >/dev/null 2>&1
openssl req -new -key "${TMP_DIR}/server.key" -out "${TMP_DIR}/server.csr" -config "${TMP_DIR}/openssl.cnf"

if [[ -r "${PKI_DIR}/ca.crt" && -r "${PKI_DIR}/ca.key" ]]; then
  cp "${PKI_DIR}/ca.crt" "${TMP_DIR}/ca.crt"
  openssl x509 -req -in "${TMP_DIR}/server.csr" \
    -CA "${PKI_DIR}/ca.crt" -CAkey "${PKI_DIR}/ca.key" -CAcreateserial \
    -out "${TMP_DIR}/server.crt" -days 825 -sha256 \
    -extensions req_ext -extfile "${TMP_DIR}/openssl.cnf" >/dev/null 2>&1
  echo "    Signed OpenBao server certificate using existing CA (${PKI_DIR}/ca.crt)."
else
  echo "    Generating fresh CA + OpenBao server certificate in temporary workspace..."
  openssl req -x509 -newkey rsa:2048 -nodes \
    -keyout "${TMP_DIR}/ca.key" -out "${TMP_DIR}/ca.crt" \
    -days 3650 -subj "/CN=Vault OpenBao k3s CA" >/dev/null 2>&1
  openssl x509 -req -in "${TMP_DIR}/server.csr" \
    -CA "${TMP_DIR}/ca.crt" -CAkey "${TMP_DIR}/ca.key" -CAcreateserial \
    -out "${TMP_DIR}/server.crt" -days 825 -sha256 \
    -extensions req_ext -extfile "${TMP_DIR}/openssl.cnf" >/dev/null 2>&1
fi

chmod 644 "${TMP_DIR}/server.key" "${TMP_DIR}/server.crt" "${TMP_DIR}/ca.crt"

echo "==> Creating/updating openbao-tls secret in namespace vault..."
"${KUBECTL[@]}" -n vault create secret generic openbao-tls \
  --from-file="ca.crt=${TMP_DIR}/ca.crt" \
  --from-file="server.crt=${TMP_DIR}/server.crt" \
  --from-file="server.key=${TMP_DIR}/server.key" \
  --dry-run=client -o yaml | "${KUBECTL[@]}" apply -f -

echo "Secrets populated cleanly in namespace vault."
