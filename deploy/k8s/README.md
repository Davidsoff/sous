# Sous on Kubernetes

A kustomization that runs one Sous pod behind an ingress controller with Authelia forward auth:
Namespace (Pod Security `restricted`), PVC for the recipe repo, Deployment, Service, Ingress
(ingress-nginx, or Traefik through the `traefik` component), NetworkPolicy and a generated ConfigMap.
Secrets are deliberately left out; you create them yourself.

Needs: Authelia 4.38 or later, an ingress controller, a CNI that enforces NetworkPolicy, and a
StorageClass for a ReadWriteOnce volume. Upstream ingress-nginx stopped getting releases and
security fixes in March 2026; on a new cluster, prefer Traefik.

## Fill in

| File | What |
| --- | --- |
| `kustomization.yaml` | `images`: your registry, image name and tag (or digest) built from the repo's `Dockerfile` |
| `config.env` | `ORIGIN` (public URL), `AUTH_TRUSTED_PROXIES`, `GIT_REMOTE_URL`, `GIT_BRANCH`, committer, optional `AUTH_ALLOWED_GROUPS`, `LLM_MODEL` |
| `ingress.yaml` | host (twice, same as `ORIGIN`), TLS secret or cert-manager issuer, Authelia `auth-url` and `auth-signin` |
| `networkpolicy.yaml` | ingress controller namespace and labels; extra egress rules for a git server or LLM on your LAN or in the cluster, or on ports other than 22, 80 and 443 |
| `pvc.yaml` | size and, without a default StorageClass, `storageClassName` |
| `traefik/` | Authelia `address` in `middleware.yaml`; Traefik's namespace in `kustomization.yaml` |

`AUTH_TRUSTED_PROXIES` is the address range of the ingress controller pods, usually the pod CIDR
(`kubectl get nodes -o jsonpath='{.items[*].spec.podCIDR}'`; k3s uses `10.42.0.0/16`). Never set
`ADDRESS_HEADER`: the app has to see the controller's own address, not one a client can send.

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

## Traefik instead of ingress-nginx

Uncomment `components: [traefik]` in `kustomization.yaml`. The component switches the Ingress to
Traefik with two Middlewares (strip client-sent `Remote-*` headers, then Authelia `forwardAuth`)
and lets only Traefik's pods through the NetworkPolicy. Middleware references include the
namespace (`sous-authelia@kubernetescrd`), so update them if you rename the namespace.

## Authelia

Authelia passes `Remote-User`, `Remote-Name`, `Remote-Email` and `Remote-Groups`; commits are made
as that user. Give the host a rule, for example:

```yaml
access_control:
  rules:
    - domain: recipes.example.com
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
- `proxy-body-size: 128m` matches the image's `BODY_SIZE_LIMIT` for photo imports.
