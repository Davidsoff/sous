#!/usr/bin/env bash
# Installs the pinned lint and infrastructure tools into .tools/ in the code repository.
# Python tools (checkov, hadolint, shellcheck, yamllint, zizmor) go into .tools/venv/bin.
# Go tools (actionlint, editorconfig-checker, kubeconform, kube-linter, kustomize, shfmt) go into .tools/bin.
# Requirements: Python 3.11 or later, Go 1.21 or later, and access to PyPI and proxy.golang.org.
# The Go tools need a newer Go, so Go downloads the pinned toolchain below (GOTOOLCHAIN).
set -euo pipefail

readonly GO_TOOLCHAIN='go1.27.4'
readonly GO_MIN_MINOR=21
readonly PYTHON_MIN_MINOR=11
readonly GO_TOOLS=(
	'github.com/rhysd/actionlint/cmd/actionlint@v1.7.12'
	'github.com/yannh/kubeconform/cmd/kubeconform@v0.8.0'
	'golang.stackrox.io/kube-linter/cmd/kube-linter@v0.8.3'
	'sigs.k8s.io/kustomize/kustomize/v5@v5.8.3'
	'mvdan.cc/sh/v3/cmd/shfmt@v3.15.0'
	'github.com/editorconfig-checker/editorconfig-checker/v3/cmd/editorconfig-checker@v3.11.3'
)

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"
tools_dir="$root/.tools"
venv="$tools_dir/venv"
requirements="$root/tools/requirements.txt"

log() { printf '==> %s\n' "$*"; }
fail() {
	printf 'install-tools: %s\n' "$*" >&2
	exit 1
}

find_python() {
	local candidate
	for candidate in python3 python; do
		if command -v "$candidate" >/dev/null 2>&1; then
			command -v "$candidate"
			return
		fi
	done
	fail 'Python 3 is not on PATH. Install Python 3.11 or later.'
}

find_go() {
	if command -v go >/dev/null 2>&1; then
		command -v go
	elif [[ -x /usr/local/go/bin/go ]]; then
		printf '%s\n' /usr/local/go/bin/go
	else
		fail "Go is not on PATH or at /usr/local/go/bin/go. Install Go 1.$GO_MIN_MINOR or later."
	fi
}

install_python_tools() {
	local python version
	python="$(find_python)"
	version="$("$python" -c 'import sys; print(sys.version_info[1] if sys.version_info[0] == 3 else 0)')"
	if ((version < PYTHON_MIN_MINOR)); then
		fail "$python is too old. Install Python 3.$PYTHON_MIN_MINOR or later."
	fi
	if [[ ! -x "$venv/bin/python" ]]; then
		log "Create the virtual environment $venv"
		"$python" -m venv "$venv"
	fi
	log "Install the Python tools from $requirements"
	"$venv/bin/python" -m pip install --quiet --disable-pip-version-check --require-hashes --only-binary=:all: -r "$requirements"
}

install_go_tools() {
	local go version minor tool
	go="$(find_go)"
	version="$(GOTOOLCHAIN=local "$go" env GOVERSION)"
	if [[ ! "$version" =~ ^go1\.([0-9]+) ]]; then
		fail "Cannot read the Go version from '$version'."
	fi
	minor="${BASH_REMATCH[1]}"
	if ((minor < GO_MIN_MINOR)); then
		fail "$go is $version. Install Go 1.$GO_MIN_MINOR or later, so that Go can download $GO_TOOLCHAIN."
	fi
	mkdir -p "$tools_dir/bin"
	for tool in "${GO_TOOLS[@]}"; do
		log "Install $tool with $GO_TOOLCHAIN"
		GOTOOLCHAIN="$GO_TOOLCHAIN" GOBIN="$tools_dir/bin" "$go" install "$tool"
	done
}

install_python_tools
install_go_tools
log "Done. The tools are in $venv/bin and $tools_dir/bin."
