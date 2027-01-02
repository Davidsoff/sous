#!/usr/bin/env bash
# Runs the infrastructure checks on the Dockerfile, deploy/k8s, the Forgejo and GitHub workflows, YAML and shell scripts.
# It uses only the pinned tools in .tools/ (npm run tools:install) and no network.
# It runs every check, prints a summary and exits with 1 if one or more checks failed.
set -euo pipefail

readonly KUBERNETES_VERSION='1.35.0'
readonly SCHEMAS='deploy/k8s/schemas'
readonly TOOLS=(
	venv/bin/hadolint
	venv/bin/checkov
	venv/bin/python
	venv/bin/shellcheck
	venv/bin/yamllint
	venv/bin/zizmor
	bin/actionlint
	bin/kube-linter
	bin/kubeconform
	bin/kustomize
	bin/shfmt
)

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"

missing=()
for tool in "${TOOLS[@]}"; do
	[[ -x ".tools/$tool" ]] || missing+=(".tools/$tool")
done
if ((${#missing[@]} > 0)); then
	printf 'lint-infra: missing tool: %s\n' "${missing[@]}" >&2
	printf 'lint-infra: Run npm run tools:install.\n' >&2
	exit 1
fi

# The pinned tools come first, so actionlint uses the pinned shellcheck and checkov the pinned kustomize.
export PATH="$root/.tools/venv/bin:$root/.tools/bin:$PATH"
# checkov: no version check on PyPI and no Prisma Cloud platform (no API key, no policy download).
export CKV_SKIP_PACKAGE_UPDATE_CHECK=true
unset BC_API_KEY PRISMA_API_URL

work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

# The skills CLI installs the skills in skills-lock.json. Sous owns and lints each other skill in .agents/skills.
locked="$(node -e 'for (const skill of Object.keys(require("./skills-lock.json").skills)) console.log(skill)')"
mapfile -t locked_skills <<<"$locked"
mapfile -t shell_files < <(
	git ls-files --cached --others --exclude-standard -- '*.sh' "${locked_skills[@]/#/:(exclude).agents/skills/}"
)

# The tools look for workflows only in .github, so the Forgejo checks name each file.
# If no file matches, the pattern stays as it is and the tools fail on it.
forgejo_workflows=(.forgejo/workflows/*.y*ml)

names=()
results=()
failed=0

run() {
	local name="$1"
	shift
	printf '\n==> %s\n' "$name"
	if "$@"; then
		results+=('pass')
	else
		results+=('FAIL')
		failed=1
	fi
	names+=("$name")
}

# checkov exits with 0 when it parses no file, so this also fails when it ran no check.
# The github_actions framework reports no resources, so the count of checks decides.
checkov_run() {
	local framework="$1"
	shift
	local out status=0
	out="$(mktemp -d "$work/checkov.XXXXXX")"
	checkov --config-file .checkov.yaml --framework "$framework" "$@" \
		--output cli --output json --output-file-path "$out/cli.txt,$out/results.json" || status=$?
	cat "$out/cli.txt"
	python -I -c '
import json, sys
data = json.load(open(sys.argv[1]))
summary = data.get("summary", data)
checks = summary["passed"] + summary["failed"] + summary["skipped"]
errors = summary["parsing_errors"]
if checks == 0 or errors > 0:
	print("checkov %s: %d checks, %d parse errors." % (sys.argv[2], checks, errors))
	print("checkov skips a file that it cannot parse. Make the file parse, or the check does not run.")
	sys.exit(1)
' "$out/results.json" "$framework" || status=1
	return "$status"
}

# checkov kustomize uses kubectl when it is on PATH. The pinned kustomize gives the same output everywhere.
checkov_kustomize_run() {
	mkdir -p "$work/kustomize"
	kustomize build deploy/k8s >"$work/kustomize/sous.yaml" || return 1
	checkov_run kubernetes --file="$work/kustomize/sous.yaml"
}

# checkov reads a workflow only if its path contains .github/workflows, so this checks a copy of each Forgejo workflow.
# One run for each file, because checkov does not report a file that it cannot parse if it can parse another file.
# CKV2_GHA_1 wants a "permissions" key. Forgejo ignores that key.
checkov_forgejo_run() {
	local copies="$work/forgejo/.github/workflows" file status=0
	mkdir -p "$copies"
	for file in "${forgejo_workflows[@]}"; do
		printf '%s\n' "$file"
		cp "$file" "$copies/" || return 1
		checkov_run github_actions --skip-check=CKV2_GHA_1 --file="$copies/${file##*/}" || status=1
	done
	return "$status"
}

kubeconform_run() {
	kustomize build deploy/k8s | kubeconform -strict -summary \
		-kubernetes-version "$KUBERNETES_VERSION" \
		-schema-location "$SCHEMAS/{{.NormalizedKubernetesVersion}}-standalone{{.StrictSuffix}}/{{.ResourceKind}}{{.KindSuffix}}.json" \
		-schema-location "$SCHEMAS/{{.Group}}/{{.ResourceKind}}_{{.ResourceAPIVersion}}.json" \
		-
}

run 'hadolint' hadolint --no-color --config .hadolint.yaml Dockerfile
run 'checkov dockerfile' checkov_run dockerfile --file=Dockerfile
run 'checkov kustomize' checkov_kustomize_run
run 'checkov github_actions' checkov_run github_actions --directory=.github/workflows
run 'checkov forgejo' checkov_forgejo_run
run 'kustomize + kubeconform' kubeconform_run
run 'kube-linter' kube-linter lint --config .kube-linter.yaml deploy/k8s
run 'actionlint' actionlint
run 'actionlint forgejo' actionlint -config-file .forgejo/actionlint.yaml "${forgejo_workflows[@]}"
run 'zizmor' zizmor --offline --no-progress .github/workflows
# In the folder .forgejo, zizmor finds the local actions but not the workflows.
run 'zizmor forgejo' zizmor --offline --no-progress --strict-collection --config .forgejo/zizmor.yml .forgejo "${forgejo_workflows[@]}"
run 'yamllint' yamllint --strict --config-file .yamllint.yml .
run 'shellcheck' shellcheck "${shell_files[@]}"
run 'shfmt' shfmt --diff "${shell_files[@]}"

printf '\n==> Summary\n'
for i in "${!names[@]}"; do
	printf '%-4s  %s\n' "${results[$i]}" "${names[$i]}"
done
if ((failed)); then
	printf '\nlint-infra: one or more checks failed.\n' >&2
	exit 1
fi
printf '\nlint-infra: all checks passed.\n'
