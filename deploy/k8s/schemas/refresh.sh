#!/usr/bin/env bash
# Downloads the JSON schemas that kubeconform uses for deploy/k8s (see README.md in this folder).
# Run it from any folder. It needs network access, curl, npx and the Python venv in .tools/.
set -euo pipefail

readonly KUBERNETES_VERSION='v1.35.0'
readonly TRAEFIK_VERSION='v3.8.0'
readonly K8S_KINDS=(
	configmap-v1
	deployment-apps-v1
	ingress-networking-v1
	namespace-v1
	networkpolicy-networking-v1
	persistentvolumeclaim-v1
	service-v1
)
readonly K8S_SOURCE="https://raw.githubusercontent.com/yannh/kubernetes-json-schema/master/$KUBERNETES_VERSION-standalone-strict"
readonly TRAEFIK_CRD="https://raw.githubusercontent.com/traefik/traefik/$TRAEFIK_VERSION/docs/content/reference/dynamic-configuration/traefik.io_middlewares.yaml"

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
root="$(cd "$here/../../.." && pwd)"
python="$root/.tools/venv/bin/python"
[[ -x "$python" ]] || {
	printf 'refresh: %s is missing. Run npm run tools:install.\n' "$python" >&2
	exit 1
}

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

k8s_dir="$here/$KUBERNETES_VERSION-standalone-strict"
rm -rf "$here"/v*-standalone-strict "$here/traefik.io"
mkdir -p "$k8s_dir" "$here/traefik.io"
for kind in "${K8S_KINDS[@]}"; do
	curl -fsSL -o "$k8s_dir/$kind.json" "$K8S_SOURCE/$kind.json"
done

curl -fsSL -o "$work/middlewares.yaml" "$TRAEFIK_CRD"
# Same conversion as kubeconform's openapi2jsonschema.py: objects with properties become strict.
"$python" -I - "$work/middlewares.yaml" "$here/traefik.io" <<'PY'
import json
import sys

import yaml


def strict(node):
	if isinstance(node, list):
		return [strict(item) for item in node]
	if not isinstance(node, dict):
		return node
	out = {key: strict(value) for key, value in node.items()}
	if out.get('format') == 'int-or-string' or out.pop('x-kubernetes-int-or-string', False):
		out.pop('format', None)
		out.pop('type', None)
		out['oneOf'] = [{'type': 'string'}, {'type': 'integer'}]
	if 'properties' in out and 'additionalProperties' not in out and not out.get('x-kubernetes-preserve-unknown-fields'):
		out['additionalProperties'] = False
	return out


source, target = sys.argv[1], sys.argv[2]
with open(source, encoding='utf-8') as handle:
	documents = list(yaml.safe_load_all(handle))
for document in documents:
	if not document or document.get('kind') != 'CustomResourceDefinition':
		continue
	kind = document['spec']['names']['kind'].lower()
	for version in document['spec']['versions']:
		schema = strict(version['schema']['openAPIV3Schema'])
		schema['$schema'] = 'http://json-schema.org/draft-07/schema#'
		with open(f"{target}/{kind}_{version['name']}.json", 'w', encoding='utf-8') as handle:
			json.dump(schema, handle, indent=2)
			handle.write('\n')
PY

cd "$root"
npx prettier --log-level warn --write "$here"
printf 'refresh: wrote the schemas for Kubernetes %s and Traefik %s.\n' "$KUBERNETES_VERSION" "$TRAEFIK_VERSION"
