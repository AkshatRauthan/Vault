#!/usr/bin/env bash
set -euo pipefail

# Build ultra-minimal production images for Vault and import directly into native k3s containerd.
# No external container registry is required.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/../.." && pwd)"

TAG="${VAULT_IMAGE_TAG:-1.0.0}"
BACKEND_IMAGE="vault-backend:${TAG}"
FRONTEND_IMAGE="vault-frontend:${TAG}"

if ! command -v docker >/dev/null 2>&1; then
  echo "Error: docker is required to build images." >&2
  exit 1
fi

if ! command -v k3s >/dev/null 2>&1; then
  echo "Error: k3s binary not found in PATH." >&2
  exit 1
fi

echo "==> Building ${BACKEND_IMAGE}..."
DOCKER_BUILDKIT=1 docker build \
  -t "${BACKEND_IMAGE}" \
  -f "${ROOT_DIR}/backend/Dockerfile" \
  "${ROOT_DIR}/backend"

echo "==> Building ${FRONTEND_IMAGE}..."
DOCKER_BUILDKIT=1 docker build \
  -t "${FRONTEND_IMAGE}" \
  -f "${ROOT_DIR}/frontend/Dockerfile" \
  "${ROOT_DIR}/frontend"

echo "==> Built image sizes:"
docker images --format "table {{.Repository}}\t{{.Tag}}\t{{.Size}}" | grep -E "REPOSITORY|vault-(backend|frontend)" || true

echo "==> Importing images into k3s containerd..."
docker save "${BACKEND_IMAGE}" "${FRONTEND_IMAGE}" | sudo k3s ctr images import -

echo "==> Verifying images in k3s containerd:"
sudo k3s ctr images ls | grep -E "vault-(backend|frontend)" || true
echo "Done."
