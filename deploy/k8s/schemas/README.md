# JSON schemas for kubeconform

`scripts/lint-infra.sh` validates the output of `kustomize build deploy/k8s` with `kubeconform -strict`. kubeconform reads the schemas only from this folder. It does not use the network.

| Folder                       | Source                                                                                                                                                           | Version           |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| `v1.35.0-standalone-strict/` | [yannh/kubernetes-json-schema](https://github.com/yannh/kubernetes-json-schema), folder `v1.35.0-standalone-strict`                                              | Kubernetes 1.35.0 |
| `traefik.io/`                | The `Middleware` CRD from [traefik/traefik](https://github.com/traefik/traefik), file `docs/content/reference/dynamic-configuration/traefik.io_middlewares.yaml` | Traefik v3.8.0    |

The folder holds only the kinds that `kustomize build deploy/k8s` produces: ConfigMap, Deployment, Ingress, Namespace, NetworkPolicy, PersistentVolumeClaim, Service and the Traefik Middleware. `refresh.sh` converts the `openAPIV3Schema` of the CRD to a strict JSON schema. It uses the same rules as `openapi2jsonschema.py` from kubeconform.

## Refresh the schemas

1. Change `KUBERNETES_VERSION`, `TRAEFIK_VERSION` or `K8S_KINDS` in `refresh.sh`.
2. Change `KUBERNETES_VERSION` in `scripts/lint-infra.sh` to the same Kubernetes version.
3. Run `deploy/k8s/schemas/refresh.sh`. It needs network access and `npm run tools:install`.
4. Run `scripts/lint-infra.sh`.
5. Review the changes with `git diff deploy/k8s/schemas`.

If you add a new kind to `deploy/k8s`, add its schema file name to `K8S_KINDS`. Otherwise kubeconform fails with "could not find schema".
