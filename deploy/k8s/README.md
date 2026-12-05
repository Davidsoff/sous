# Sous on Kubernetes

A kustomization that runs one Sous pod behind Traefik with Authelia forward auth: Namespace
(Pod Security `restricted`), PVC for the recipe repo, Deployment, Service, two Traefik Middlewares,
an Ingress, a NetworkPolicy and a generated ConfigMap. Secrets are deliberately left out; you
create them yourself.

Needs: Traefik v3 with its Kubernetes Ingress and CRD providers (k3s ships both), Authelia 4.38 or
later, a CNI that enforces NetworkPolicy, and a StorageClass for a ReadWriteOnce volume.

The route is a standard `networking.k8s.io/v1` Ingress with Traefik annotations rather than an
IngressRoute: forward auth only needs the `router.middlewares` annotation, so there was no reason
to tie the route itself to Traefik's CRDs. ingress-nginx is no longer supported here (upstream
stopped releases and security fixes in March 2026); the old manifests are in git history.

## Fill in

| File | What |
| --- | --- |
| `kustomization.yaml` | `images`: your registry, image name and tag (or digest) built from the repo's `Dockerfile` |
| `config.env` | `ORIGIN` (defaults to `https://sous.thuis.davidsoff.nl`), `AUTH_TRUSTED_PROXIES`, `GIT_REMOTE_URL`, `GIT_BRANCH`, committer, optional `AUTH_ALLOWED_GROUPS`, `LLM_MODEL` |
| `ingress.yaml` | host (twice, same as `ORIGIN`); optionally `secretName` for the wildcard certificate (see TLS) |
| `middleware.yaml` | Authelia's in-cluster service and namespace in the `forwardAuth` `address` |
| `networkpolicy.yaml` | Traefik's namespace and pod labels (k3s: `kube-system`, `app.kubernetes.io/name: traefik`); extra egress rules for a git server or LLM on your LAN or in the cluster, or on ports other than 22, 80 and 443 |
| `pvc.yaml` | size and, without a default StorageClass, `storageClassName` |

`AUTH_TRUSTED_PROXIES` must cover Traefik's pod addresses, usually the whole pod CIDR
(`kubectl get nodes -o jsonpath='{.items[*].spec.podCIDR}'`; k3s uses `10.42.0.0/16`). If Traefik
runs with `hostNetwork`, its traffic comes from the node addresses instead: list those here and
use an `ipBlock` for them in the NetworkPolicy. Never set `ADDRESS_HEADER`: the app has to see
Traefik's own address, not one a client can send.

The Middleware references in `ingress.yaml` include the namespace
(`sous-authelia@kubernetescrd`); kustomize doesn't rewrite them, so update them if you rename it.

## TLS

Nothing here requests a certificate (no cert-manager annotation, no `certResolver`). The Ingress
enables TLS on the `websecure` entrypoint and uses the existing `*.thuis.davidsoff.nl` wildcard in
one of two ways:

- **Traefik's default certificate (the default here).** If the wildcard is the `defaultCertificate`
  of Traefik's `TLSStore` named `default` (or set through the Helm chart's `tlsStore` values), the
  Ingress's `tls` entry needs no `secretName` and there is nothing to do.
- **The wildcard Secret by name.** Uncomment `secretName` in `ingress.yaml`. An Ingress can only
  use a Secret in its own namespace, so the Secret has to exist in `sous` as well. Keep a copy in
  sync with [reflector](https://github.com/emberstack/kubernetes-reflector) (annotate the source
  Secret with `reflector.v1.k8s.emberstack.com/reflection-allowed: "true"`,
  `reflection-allowed-namespaces: "sous"`, `reflection-auto-enabled: "true"` and
  `reflection-auto-namespaces: "sous"`; with cert-manager, put them in the Certificate's
  `secretTemplate`) or [kubernetes-replicator](https://github.com/mittwald/kubernetes-replicator)
  (`replicator.v1.mittwald.de/replicate-to: "sous"`). A one-off copy works too, but goes stale
  when the certificate renews:

  ```sh
  kubectl -n <source-namespace> get secret <wildcard-secret> -o json \
    | jq '{apiVersion, kind, type, data, metadata: {name: .metadata.name, namespace: "sous"}}' \
    | kubectl apply -f -
  ```

Plain HTTP is not routed to the app. For an HTTP to HTTPS redirect, configure it on Traefik's
`web` entrypoint.

## Secrets

Never commit filled-in Secrets. `examples/secrets.example.yaml` shows the names and keys with
placeholders only. Create the real ones with `kubectl` as below, or produce Secrets with the same
names and keys through sealed-secrets or external-secrets. Keep the source files outside the repo.

```sh
kubectl apply -f deploy/k8s/namespace.yaml

# sous-env: environment variables. Every key is optional; files may end in a newline.
kubectl -n sous create secret generic sous-env \
  --from-file=GIT_TOKEN=$HOME/secrets/sous/git-token \
  --from-file=LLM_API_KEY=$HOME/secrets/sous/llm-api-key

# sous-git-ssh: only for SSH remotes, mounted read-only at /etc/sous/git with mode 0400.
ssh-keygen -t ed25519 -N '' -C sous -f $HOME/secrets/sous/deploy-key   # add the .pub as a deploy key with write access
ssh-keyscan git.example.com > $HOME/secrets/sous/known_hosts           # compare with the host's published fingerprints
kubectl -n sous create secret generic sous-git-ssh \
  --from-file=ssh-privatekey=$HOME/secrets/sous/deploy-key \
  --from-file=known_hosts=$HOME/secrets/sous/known_hosts
```

For SSH, also set `GIT_REMOTE_URL` to an `ssh://` or `git@host:path` URL and uncomment
`GIT_SSH_KEY_FILE` and `GIT_KNOWN_HOSTS_FILE` in `config.env`. Credentials reach git only through
these Secrets: never put a token in `GIT_REMOTE_URL`. Use a token or key scoped to the recipe
repository alone.

## Apply

```sh
kubectl kustomize deploy/k8s            # review the output
kubectl apply -k deploy/k8s
kubectl -n sous rollout status deployment/sous
```

A changed `config.env` rolls the pod by itself; after changing a Secret, run
`kubectl -n sous rollout restart deployment/sous`. The first start clones the repo before the
server listens; the startup probe allows five minutes.

## Authelia

The `authelia` Middleware sends every request to Authelia's `/api/authz/forward-auth` endpoint
and copies `Remote-User`, `Remote-Groups`, `Remote-Email` and `Remote-Name` from its answer;
commits are made as that user. The `strip-remote-headers` Middleware runs first and drops any
`Remote-*` headers a client sent. Authelia redirects signed-out users to the portal set in its
session cookie configuration. In Authelia's config (placeholders; FILL IN your portal URL and group):

```yaml
session:
  cookies:
    - domain: thuis.davidsoff.nl
      authelia_url: https://auth.thuis.davidsoff.nl
access_control:
  rules:
    - domain: sous.thuis.davidsoff.nl
      policy: two_factor
      subject: ['group:household']
```

## Why it is shaped this way

- The app trusts `Remote-*` headers from any address in `AUTH_TRUSTED_PROXIES`. The NetworkPolicy
  is what keeps other pods in that range from calling it directly, so it has to be enforced.
- One replica with `Recreate`: the git work tree lives on a ReadWriteOnce volume and a single
  process owns it. On shutdown the app commits and pushes pending changes within the 90 s grace period.
- The image runs as uid 10001; `fsGroup: 10001` makes the volume writable and the app creates
  `/data/recipes` itself. The root filesystem is read-only; `/tmp` and `$HOME` are emptyDirs.
- Uploads: the image's `BODY_SIZE_LIMIT` is 128M (a photo import sends up to 8 x 15 MB). Traefik
  sets no request body limit by default, so no Buffering Middleware is needed. Traefik v3 does
  give an entrypoint 60 s to read a whole request, body included
  (`respondingTimeouts.readTimeout`); raise it on `websecure` if big imports over a slow uplink
  fail (on k3s, through a `HelmChartConfig` for `traefik` in `kube-system`). Slow AI imports are
  fine: Traefik doesn't time out waiting for the app's response by default.
