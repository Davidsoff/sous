# Sous on Kubernetes

This directory is a kustomization. It runs one Sous pod behind Traefik with Authelia forward auth.
It contains these resources:

- a Namespace (Pod Security `restricted`)
- a PVC for the recipe repository and the encrypted file with the Picnic session key
- a Deployment and a Service
- two Traefik Middlewares and an Ingress
- a NetworkPolicy
- a generated ConfigMap

The kustomization does not contain Secrets. This is intentional: you create them yourself.

Requirements:

- Traefik v3 with its Kubernetes Ingress provider and its CRD provider (k3s includes the two
  providers)
- Authelia 4.38 or later
- a CNI that enforces NetworkPolicy
- a StorageClass for a ReadWriteOnce volume

The route is a standard `networking.k8s.io/v1` Ingress with Traefik annotations, not an
IngressRoute. Forward auth needs only the `router.middlewares` annotation. Thus, there is no reason
to make the route itself depend on the Traefik CRDs. This kustomization does not support
ingress-nginx anymore: upstream stopped releases and security fixes in March 2026. The old
manifests are in the git history.

## Fill in

| File                 | What                                                                                                                                                                                                            |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kustomization.yaml` | `images`: your registry, image name and image digest (`sha256:…`), built from the repository's `Dockerfile` (see Image)                                                                                         |
| `config.env`         | `ORIGIN` (the default is `https://sous.thuis.davidsoff.nl`), `AUTH_TRUSTED_PROXIES`, `GIT_REMOTE_URL`, `GIT_BRANCH`, the committer, optional `AUTH_ALLOWED_GROUPS`, `LLM_MODEL`                                 |
| `ingress.yaml`       | the host (two times, the same as `ORIGIN`); optional `secretName` for the wildcard certificate (see TLS)                                                                                                        |
| `middleware.yaml`    | the in-cluster service and namespace of Authelia in the `forwardAuth` `address`                                                                                                                                 |
| `networkpolicy.yaml` | the namespace and pod labels of Traefik (k3s: `kube-system`, `app.kubernetes.io/name: traefik`); more egress rules for a git server or LLM on your LAN or in the cluster, or on ports other than 22, 80 and 443 |
| `pvc.yaml`           | the size and, if the cluster has no default StorageClass, `storageClassName`                                                                                                                                    |

`AUTH_TRUSTED_PROXIES` must include the pod addresses of Traefik. Usually this is the full pod CIDR
(`kubectl get nodes -o jsonpath='{.items[*].spec.podCIDR}'`; k3s uses `10.42.0.0/16`). If Traefik
runs with `hostNetwork`, its traffic comes from the node addresses. In that case, put the node
addresses in `AUTH_TRUSTED_PROXIES` and use an `ipBlock` for them in the NetworkPolicy.

Do not set `ADDRESS_HEADER`. The app must see the address of Traefik itself, not an address that a
client can send.

The Middleware references in `ingress.yaml` include the namespace (`sous-authelia@kubernetescrd`).
Kustomize does not change these references. If you change the name of the namespace, update them.

## Image

The kustomization pins the image by its digest, not by a tag. A tag can move to a different image. A
digest always identifies the same image.

1. Build the image from the `Dockerfile` in the repository root.
2. Push the image to your registry.
3. Find the digest with `docker buildx imagetools inspect registry.example.com/sous:<tag>`.
4. Put the digest in `digest` in `kustomization.yaml`.

You can use `newTag` instead of `digest`. Then the checks in `npm run lint:infra` fail (checkov `CKV_K8S_43`).

## CI checks

The `lint` job in `.github/workflows/ci.yml` and `.forgejo/workflows/ci.yml` runs `npm run lint:infra`. These tools check the manifests and the build files:

| Tool        | What it checks                                                                         |
| ----------- | -------------------------------------------------------------------------------------- |
| kubeconform | The output of `kustomize build deploy/k8s` against the schemas in `deploy/k8s/schemas` |
| kube-linter | `deploy/k8s` (`.kube-linter.yaml`)                                                     |
| checkov     | The kustomize output, the `Dockerfile` and the workflows (`.checkov.yaml`)             |
| hadolint    | The `Dockerfile` (`.hadolint.yaml`)                                                    |
| actionlint  | The workflows in `.github/workflows` and `.forgejo/workflows`                          |
| zizmor      | The workflows, and the local actions in `.forgejo`, for security problems              |

The script also runs yamllint, shellcheck and shfmt. It runs every check and prints a summary. It exits with 1 if one check fails.

actionlint, zizmor and checkov are tools for GitHub. They do not find `.forgejo/workflows` without help, so the script gives them each Forgejo workflow:

- actionlint and zizmor get the name of each file.
- checkov reads only files in a `.github/workflows` folder. The script gives it a temporary copy of each file.

These rules are off for the Forgejo workflows:

| Tool       | Rule                                                 | Reason                                                                                        |
| ---------- | ---------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| actionlint | `unexpected key "init"` (`.forgejo/actionlint.yaml`) | Forgejo has the key `init` for a container. GitHub does not have it.                          |
| zizmor     | `excessive-permissions` (`.forgejo/zizmor.yml`)      | The rule wants a `permissions` key. Forgejo ignores this key.                                 |
| zizmor     | `self-repository` (`.forgejo/zizmor.yml`)            | The rule wants `uses: $/...` for a local action. The Forgejo runner knows only `uses: ./...`. |
| checkov    | `CKV2_GHA_1` (`scripts/lint-infra.sh`)               | The rule reads the `permissions` key. Forgejo ignores this key.                               |

The smoke test action ignores the zizmor rule `unpinned-images` on one line. The rule reads the path of the `Dockerfile` as the name of an image.

actionlint and checkov do not check the local actions in `.forgejo/actions`. zizmor checks them, and shellcheck and shfmt check their scripts.

actionlint does not know other syntax that only Forgejo has. Use `github.ref`, not `forgejo.ref`, and write an action without a full URL.

The `image` job builds the `Dockerfile` and starts the container with `AUTH_MODE=none`. It waits up to 60 seconds for `/healthz`. It fails if the container does not run as uid 10001. On Forgejo, the smoke test checks less: see "CI" in the [`README.md`](../../README.md#ci) of the code repository.

To run the checks on your computer:

1. Install Python 3.11 or later.
2. Run `npm run tools:install`. It installs the pinned tools into `.tools/`.
3. Run `npm run lint:infra`. The script uses no network.

If you change a manifest, run `npm run lint:infra` before you commit. Lefthook runs the same script when you stage a file in `deploy/`, `.forgejo/`, `.github/` or the `Dockerfile`.

## TLS

This kustomization does not request a certificate (no cert-manager annotation, no `certResolver`).
The Ingress enables TLS on the `websecure` entrypoint. It uses the existing
`*.thuis.davidsoff.nl` wildcard certificate in one of two ways:

- **Traefik's default certificate (the default in this kustomization).** The wildcard certificate is
  the `defaultCertificate` of the Traefik `TLSStore` named `default` (or you set it through the
  `tlsStore` values of the Helm chart). In this case, the `tls` entry of the Ingress needs no
  `secretName`, and you do not have to do more.
- **The wildcard Secret by name.** Remove the comment from `secretName` in `ingress.yaml`. An
  Ingress can use a Secret only from its own namespace. Thus, the Secret must also exist in `sous`.
  Use one of these tools to keep the copy current:
  - [reflector](https://github.com/emberstack/kubernetes-reflector): Add these annotations to the
    source Secret: `reflector.v1.k8s.emberstack.com/reflection-allowed: "true"`,
    `reflection-allowed-namespaces: "sous"`, `reflection-auto-enabled: "true"` and
    `reflection-auto-namespaces: "sous"`. With cert-manager, put the annotations in the
    `secretTemplate` of the Certificate.
  - [kubernetes-replicator](https://github.com/mittwald/kubernetes-replicator): Add the annotation
    `replicator.v1.mittwald.de/replicate-to: "sous"`.

  You can also make a one-time copy. But the copy becomes old when the certificate renews:

  ```sh
  kubectl -n <source-namespace> get secret <wildcard-secret> -o json \
    | jq '{apiVersion, kind, type, data, metadata: {name: .metadata.name, namespace: "sous"}}' \
    | kubectl apply -f -
  ```

Traefik does not send plain HTTP to the app. For a redirect from HTTP to HTTPS, configure it on the
Traefik `web` entrypoint.

## Secrets

Do not commit filled-in Secrets. `examples/secrets.example.yaml` shows the names and keys, with
placeholders only. Keep the source files outside the repository.

1. Create the namespace.
2. Create the `sous-env` Secret. If you upgrade from a version that used environment variables, keep
   the key names. If you keep your own `config.env`, add `GIT_TOKEN_FILE` to it (and `LLM_API_KEY_FILE`
   if you use AI import). Without these lines, Sous starts without a token and fails at the first push.
3. For an SSH remote, create a deploy key and a `known_hosts` file, then create the `sous-git-ssh`
   Secret.

Use `kubectl` as shown below. As an alternative, make Secrets with the same names and keys through
sealed-secrets or external-secrets.

```sh
kubectl apply -f deploy/k8s/namespace.yaml

# The encryption key for the Picnic session key. Leave it out if the household does not use Picnic.
openssl rand -base64 32 > $HOME/secrets/sous/secrets-key

# sous-env: mounted as files in /var/run/secrets/sous. Every key is optional. A file can end in a newline; Sous removes it.
kubectl -n sous create secret generic sous-env \
  --from-file=GIT_TOKEN=$HOME/secrets/sous/git-token \
  --from-file=LLM_API_KEY=$HOME/secrets/sous/llm-api-key \
  --from-file=SECRETS_KEY=$HOME/secrets/sous/secrets-key

# sous-git-ssh: only for SSH remotes, mounted read-only at /etc/sous/git with mode 0400.
ssh-keygen -t ed25519 -N '' -C sous -f $HOME/secrets/sous/deploy-key   # add the .pub as a deploy key with write access
ssh-keyscan git.example.com > $HOME/secrets/sous/known_hosts           # compare with the host's published fingerprints
kubectl -n sous create secret generic sous-git-ssh \
  --from-file=ssh-privatekey=$HOME/secrets/sous/deploy-key \
  --from-file=known_hosts=$HOME/secrets/sous/known_hosts
```

For SSH, also do these steps in `config.env`:

1. Set `GIT_REMOTE_URL` to an `ssh://` or `git@host:path` URL.
2. Remove the `#` mark from `GIT_SSH_KEY_FILE` and `GIT_KNOWN_HOSTS_FILE`.

Sous ignores `GIT_TOKEN_FILE` when `GIT_SSH_KEY_FILE` is set. The `sous-env` Secret of an SSH remote
does not need a `GIT_TOKEN` key.

Sous reads `sous-env` as files, not as environment variables. The Deployment mounts the Secret
read-only at `/var/run/secrets/sous` with mode 0400. Each key is a file:

| Key           | File                                | Variable in `config.env` | Default in `config.env` |
| ------------- | ----------------------------------- | ------------------------ | ----------------------- |
| `GIT_TOKEN`   | `/var/run/secrets/sous/GIT_TOKEN`   | `GIT_TOKEN_FILE`         | on                      |
| `LLM_API_KEY` | `/var/run/secrets/sous/LLM_API_KEY` | `LLM_API_KEY_FILE`       | off (has a `#` mark)    |
| `SECRETS_KEY` | `/var/run/secrets/sous/SECRETS_KEY` | `SECRETS_KEY_FILE`       | off (has a `#` mark)    |

The Secret itself is optional. If a `*_FILE` variable is set and its file does not exist, Sous does
not start and the log names the variable and the path. Add a `#` mark to the variable for each key
that the Secret does not have. The exception is `GIT_TOKEN_FILE`: Sous ignores it when
`GIT_SSH_KEY_FILE` is set. Do not set `GIT_TOKEN`,
`LLM_API_KEY` or `SECRETS_KEY` in `config.env` as well: Sous does not start if both forms are set.

To use Picnic, do these steps:

1. Add the `SECRETS_KEY` key to the `sous-env` Secret.
2. Remove the `#` mark from `SECRETS_KEY_FILE` in `config.env`.
3. If you keep your own `config.env`, add `SECRETS_DIR=/data/secrets` to it.
4. Turn on Picnic on the Settings page of Sous, and connect the account.

Sous writes the session key to the encrypted file `/data/secrets/picnic.enc` on the volume. A backup of
the volume does not show the session key without `SECRETS_KEY`. Keep the encryption key out of that
backup. If you change the encryption key, connect Picnic again.

Credentials go to git only through these Secrets. Do not put a token in `GIT_REMOTE_URL`. Use a
token or key that gives access only to the recipe repository.

## Apply

```sh
kubectl kustomize deploy/k8s            # review the output
kubectl apply -k deploy/k8s
kubectl -n sous rollout status deployment/sous
```

If you change `config.env`, kustomize generates a new ConfigMap and Kubernetes replaces the pod
automatically. After you change a Secret, run `kubectl -n sous rollout restart deployment/sous`.

At the first start, the app clones the recipe repository before the server listens. The startup
probe allows five minutes for this.

## Authelia

The `authelia` Middleware sends each request to the Authelia endpoint `/api/authz/forward-auth`.
It copies `Remote-User`, `Remote-Groups`, `Remote-Email` and `Remote-Name` from the answer. Sous
makes commits as that user. The `strip-remote-headers` Middleware runs first. It removes all
`Remote-*` headers that a client sent. Authelia sends signed-out users to the sign-in portal that
its session cookie configuration sets.

Add this to the Authelia configuration (placeholders; FILL IN your portal URL and group):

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

## Why the kustomization has this design

- The app trusts `Remote-*` headers from all addresses in `AUTH_TRUSTED_PROXIES`. Other pods in that
  range can also send requests to the app directly. The NetworkPolicy prevents this, so the cluster
  must enforce it.
- One replica with `Recreate`: the git work tree is on a ReadWriteOnce volume, and a single process
  owns it. At shutdown, the app commits and pushes the pending changes in the grace period of 90 s.
- The image runs as uid 10001. `fsGroup: 10001` makes the volume writable, and the app creates
  `/data/recipes` itself. The root filesystem is read-only. `/tmp` and `$HOME` are emptyDirs.
- Uploads: the `BODY_SIZE_LIMIT` of the image is 128M (a photo import sends up to 8 x 15 MB). By
  default, Traefik sets no limit on the request body. Thus, you do not need a Buffering Middleware.
- Traefik v3 gives an entrypoint 60 s to read a full request, body included
  (`respondingTimeouts.readTimeout`). If large imports over a slow uplink fail, increase this value
  on `websecure`. On k3s, use a `HelmChartConfig` for `traefik` in `kube-system`.
- Slow AI imports do not cause a problem: by default, Traefik has no timeout while it waits for the
  response of the app.
