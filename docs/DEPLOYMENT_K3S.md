# Vault Kubernetes (`k3s`) & Observability Guide — `v1.0.0`

Deploy Vault onto native **k3s** using minimal multi-stage Alpine images, an external **MongoDB Atlas** cluster, isolated **Redis + OpenBao** stateful storage, **Traefik** ingress, and a full **Prometheus + Blackbox Exporter + Loki + Promtail + Grafana** observability stack.

---

## 1. Cluster Architecture & Resource Footprint

<p align="center">
  <img src="./assets/diagram-k3s-architecture.png" alt="Vault v1.0.0 Native k3s Cluster & Observability Architecture" width="100%" />
</p>

| Namespace | Workload | Image | Purpose |
|---|---|---|---|
| `vault` | `vault-frontend` (`Deployment`, 2 replicas) | `vault-frontend:1.0.0` (`nginx:1.27-alpine`) | Serves static SPA + proxies `/api/` to backend |
| `vault` | `vault-backend` (`Deployment`, 2–5 HPA replicas) | `vault-backend:1.0.0` (`node:24-alpine` + `qpdf`) | REST API, cryptographic signing/verification, `/metrics` |
| `vault` | `redis` (`StatefulSet`, `1Gi` `local-path`) | `redis:7-alpine` + `redis_exporter:v1.67.0-alpine` | Sessions, CSRF tokens, rate limits, Redis metrics (`9121`) |
| `vault` | `openbao` (`StatefulSet`, `2Gi` `local-path`) | `openbao/openbao:2.7.0` | Transit signing (`Ed25519`/`ECDSA`), encryption, TLS |
| `monitoring` | `prometheus` + `blackbox-exporter` (`5Gi` `local-path`) | `prom/prometheus:v3.2.1`, `prom/blackbox-exporter:v0.25.0` | Scrapes `/metrics`, Redis exporter, HTTP health probes, alerts |
| `monitoring` | `loki` + `promtail` (`2Gi` `local-path`) | `grafana/loki:3.4.2`, `grafana/promtail:3.4.2` | Structured pod log aggregation across `/var/log/pods` |
| `monitoring` | `grafana` (`1Gi` `local-path`) | `grafana/grafana:11.6.0` | Pre-provisioned `Vault Overview` dashboard + Loki/PromQL |

- **Database:** External **MongoDB Atlas** (configured via `MONGO_URI` inside Kubernetes `Secret/vault-secrets`; no in-cluster MongoDB).
- **Network Isolation:** `k8s/base/40-network-policies.yaml` locks Redis (`6379`) and OpenBao (`8200`) strictly to `vault-backend` pods (plus port `9121` from `monitoring` for Redis Exporter).

---

## 2. One-Stop Setup & Lifecycle Scripts

For a complete automated setup from scratch (builds/imports images, creates `backend/.env.k8s` without modifying `backend/.env`, deploys all manifests, initializes/unseals OpenBao, bootstraps Transit keys/policies, saves all 4 OpenBao credentials into `backend/.env.k8s`, refreshes `vault-secrets`, and rolls `vault-backend`):

```bash
./k8s/scripts/setup-all.sh
# Or if images are already built & imported:
./k8s/scripts/setup-all.sh --skip-build
```

To pause or resume the cluster cleanly while preserving all PVCs, secrets, and Grafana data (with automatic OpenBao unsealing from `backend/.env.k8s`):

```bash
./k8s/scripts/cluster.sh stop     # scales workloads to 0
./k8s/scripts/cluster.sh start    # starts Redis/OpenBao, unseals, starts app & monitoring
./k8s/scripts/cluster.sh status   # shows pods, OpenBao seal state, and /api/health
```

---

## 3. Manual Step-by-Step Prerequisites

1. Native `k3s` running with `kubectl` and `traefik` ingress (bundled with k3s by default).
   - If `kubectl` asks for `localhost:8080`, export your k3s kubeconfig once:
     ```bash
     mkdir -p ~/.kube && sudo cp /etc/rancher/k3s/k3s.yaml ~/.kube/config && sudo chown "$USER:$USER" ~/.kube/config && chmod 600 ~/.kube/config
     ```
     *(The helper scripts in `k8s/scripts/` also fall back to `sudo k3s kubectl` automatically.)*
2. `docker` (with BuildKit) and `openssl` + `python3` installed locally.
3. `backend/.env` populated from `backend/.env.example` with a valid **MongoDB Atlas** `MONGO_URI` (`mongodb+srv://...`).
4. Add local host entries to `/etc/hosts` for Traefik ingress testing:

```bash
echo "127.0.0.1 vault.local grafana.vault.local" | sudo tee -a /etc/hosts
```

---

## 3. Build & Import Minimal Images into k3s

No remote registry is needed — images are built locally and imported straight into k3s containerd:

```bash
./k8s/scripts/build-and-import.sh
```

What makes the images lean:
- **Backend ([`backend/Dockerfile`](../backend/Dockerfile)):** Multi-stage `node:24-alpine` build running `pnpm install --frozen-lockfile`, `pnpm build`, and `pnpm prune --prod`, copying only compiled `dist/`, production `node_modules`, and `qpdf` into a non-root `node` runtime.
- **Frontend ([`frontend/Dockerfile`](../frontend/Dockerfile)):** Builds Vite assets on `node:24-alpine` and copies only static files + [`nginx.conf`](../frontend/nginx.conf) onto `nginx:1.27-alpine`.

---

## 4. Populate Kubernetes Secrets & OpenBao Cluster TLS

Run the secret generator script to populate `vault-secrets` (from `backend/.env`) and `openbao-tls` (minting a server certificate with SANs covering `openbao.vault.svc.cluster.local` signed by your existing `backend/.docker/openbao/pki/ca.crt` if present):

```bash
./k8s/scripts/create-secrets.sh
```

> **Note:** Real secrets are never stored in Git ([`k8s/base/02-secrets.example.yaml`](../k8s/base/02-secrets.example.yaml) is a template only). The script verifies `MONGO_URI` is not pointing to `localhost`/`127.0.0.1` unless `--allow-local-mongo` is explicitly passed.

---

## 5. Deploy Manifests & Observability Stack

```bash
./k8s/scripts/deploy.sh
```

This applies:
- `k8s/base/` (`00-namespaces.yaml`, `01-config.yaml`, `10-redis.yaml`, `11-openbao.yaml`, `20-backend.yaml`, `21-frontend.yaml`, `30-ingress.yaml`, `40-network-policies.yaml`)
- `k8s/monitoring/` (`01-prometheus.yaml`, `02-loki-promtail.yaml`, `03-grafana.yaml`)

---

## 6. Initialize, Unseal & Bootstrap OpenBao (`v1` One-Time Setup)

On a fresh `openbao` PVC, OpenBao starts uninitialized and sealed:

```bash
# 1. Initialize Raft storage (save unseal keys & root token securely!)
kubectl -n vault exec -it openbao-0 -- bao operator init -key-shares=1 -key-threshold=1 \
  -tls-skip-verify

# 2. Unseal OpenBao using the unseal key printed above
kubectl -n vault exec -it openbao-0 -- bao operator unseal -tls-skip-verify
```

Next, port-forward OpenBao locally and run the existing Vault bootstrap script to enable Transit mounts, create the platform certification key, and mint a scoped `vault-app` token:

```bash
# Terminal A: forward OpenBao TLS port
kubectl -n vault port-forward svc/openbao 8200:8200

# Terminal B: bootstrap OpenBao & issue the app token
cd backend
OPENBAO_ADDR=https://localhost:8200 pnpm openbao:bootstrap -- --issue-app-token
```

Copy the minted `OPENBAO_TOKEN` and `VAULT_PLATFORM_PINNED_KEYS_JSON` into `backend/.env`, re-run `./k8s/scripts/create-secrets.sh`, and roll the backend so both replicas pick up the token:

```bash
./k8s/scripts/create-secrets.sh
kubectl -n vault rollout restart deployment/vault-backend
kubectl -n vault rollout status deployment/vault-backend
```

> **Tip:** Whenever a node reboots and the `openbao-0` pod restarts, run `kubectl -n vault exec -it openbao-0 -- bao operator unseal -tls-skip-verify` to unseal Raft storage before `vault-backend` readiness probes turn green.

---

## 7. Verify Endpoints, Metrics & Monitoring

1. **Application:** Open [http://vault.local](http://vault.local) and check API health:
   ```bash
   curl -s http://vault.local/api/health
   ```
2. **Backend Prometheus Metrics:** Exposed internally on port `3300` at `/metrics` ([`backend/src/modules/health/metrics.ts`](../backend/src/modules/health/metrics.ts)):
   - `vault_http_requests_total` (`method`, `route`, `status`)
   - `vault_http_request_duration_seconds` histogram
   - `vault_document_operations_total` (`operation`: `sign` / `verify`, `media_type`, `outcome`)
   - Default Node.js runtime & event-loop metrics (`vault_node_process_*`, `vault_node_nodejs_*`)
3. **Grafana Dashboard:** Open [http://grafana.vault.local](http://grafana.vault.local) (`admin` / `vault-admin-123` — change `GF_SECURITY_ADMIN_PASSWORD` in [`k8s/monitoring/03-grafana.yaml`](../k8s/monitoring/03-grafana.yaml) or move to a Secret for shared clusters).
   - Navigate to **Dashboards -> Vault Platform -> Vault Platform Observability (v1.0.0)** for request RPS, p95 latency, 5xx rate, Redis memory, document signing/verification throughput, and live backend/OpenBao logs from Loki.
4. **Built-in Prometheus Alert Rules:** Defined in [`k8s/monitoring/01-prometheus.yaml`](../k8s/monitoring/01-prometheus.yaml):
   - `VaultEndpointDown`: Blackbox probe failure > `1m`
   - `VaultHigh5xxRate`: Backend 5xx ratio > `5%` for `2m`
   - `VaultHighLatencyP95`: Backend p95 latency > `2.0s` for `3m`

---

## 8. Run Playwright E2E Suite Against k3s

```bash
cd tests
BASE_URL=http://vault.local npx playwright test
```
