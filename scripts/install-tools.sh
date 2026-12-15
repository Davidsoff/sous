#!/usr/bin/env bash
# Installs the pinned lint and infrastructure tools into .tools/ in the code repository.
# Python tools (checkov, hadolint, shellcheck, yamllint, zizmor) go into .tools/venv/bin.
# Binary tools (actionlint, editorconfig-checker, kubeconform, kube-linter, kustomize, shfmt) go into .tools/bin.
# Requirements: Python 3.11 or later, curl, tar, and access to PyPI and github.com.
set -euo pipefail

readonly PYTHON_MIN_MINOR=11

# The release pages of the binary tools. Each tool has one pinned version.
release_base() {
	case "$1" in
	actionlint) echo 'https://github.com/rhysd/actionlint/releases/download/v1.7.12' ;;
	editorconfig-checker) echo 'https://github.com/editorconfig-checker/editorconfig-checker/releases/download/v3.11.3' ;;
	kubeconform) echo 'https://github.com/yannh/kubeconform/releases/download/v0.8.0' ;;
	kube-linter) echo 'https://github.com/stackrox/kube-linter/releases/download/v0.8.3' ;;
	kustomize) echo 'https://github.com/kubernetes-sigs/kustomize/releases/download/kustomize%2Fv5.8.3' ;;
	shfmt) echo 'https://github.com/mvdan/sh/releases/download/v3.15.0' ;;
	*) return 1 ;;
	esac
}

# Columns: tool, platform, SHA-256 of the asset, asset name, path of the binary in the archive ("-" for a bare binary).
# kube-linter and shfmt publish no checksum file. Their hashes come from the first download of the asset.
readonly BINARY_TOOLS='
actionlint           linux-amd64  8aca8db96f1b94770f1b0d72b6dddcb1ebb8123cb3712530b08cc387b349a3d8  actionlint_1.7.12_linux_amd64.tar.gz    actionlint
actionlint           linux-arm64  325e971b6ba9bfa504672e29be93c24981eeb1c07576d730e9f7c8805afff0c6  actionlint_1.7.12_linux_arm64.tar.gz    actionlint
actionlint           darwin-amd64 5b44c3bc2255115c9b69e30efc0fecdf498fdb63c5d58e17084fd5f16324c644  actionlint_1.7.12_darwin_amd64.tar.gz   actionlint
actionlint           darwin-arm64 aba9ced2dee8d27fecca3dc7feb1a7f9a52caefa1eb46f3271ea66b6e0e6953f  actionlint_1.7.12_darwin_arm64.tar.gz   actionlint
editorconfig-checker linux-amd64  6a73858f8906e466910fb3b3b525c206b27dacdad138910b0b0513f021ab32c4  ec-linux-amd64.tar.gz                   bin/ec-linux-amd64
editorconfig-checker linux-arm64  6d333917ad3c21cf0a23c191ec660549de381e6df56ee5e76ace0c513da2b7b4  ec-linux-arm64.tar.gz                   bin/ec-linux-arm64
editorconfig-checker darwin-amd64 126c8fa83500389078f6b2072a04170f063787ec9905e5d1ab69a5a62ee5b10d  ec-darwin-amd64.tar.gz                  bin/ec-darwin-amd64
editorconfig-checker darwin-arm64 eeb0e5d1db4a913277da781bc40802542eb42c4f3f43b7c87c000714dd905faf  ec-darwin-arm64.tar.gz                  bin/ec-darwin-arm64
kubeconform          linux-amd64  9bc2bffbf71f261128533edaf912153948b7ff238f9a531ae6d34466ec287883  kubeconform-linux-amd64.tar.gz          kubeconform
kubeconform          linux-arm64  1f53fc8e81258197a35e8603054162a5af1de8c5af13746c71ab680d9534ed87  kubeconform-linux-arm64.tar.gz          kubeconform
kubeconform          darwin-amd64 71dbc87ac9f24099a62b93570e65aa06312ba6ac8aea63b7f86e9d999edf5a92  kubeconform-darwin-amd64.tar.gz         kubeconform
kubeconform          darwin-arm64 f84f4dfbebf4a6b0b230385fa065a39ea35e02608c2b50d025dcf64775a69d67  kubeconform-darwin-arm64.tar.gz         kubeconform
kube-linter          linux-amd64  1a6d8419b11971372971fdbc22682b684ebfb7cf1c39591662d1b6ca736c41df  kube-linter-linux.tar.gz                kube-linter
kube-linter          linux-arm64  802e1b09eabd08f6f0a060a6b8ab2bf7bc7e6bf4f673bb2692303704c84b3e22  kube-linter-linux_arm64.tar.gz          kube-linter
kube-linter          darwin-amd64 c62e8af3c9df2557c7a3922119ea1b35597794737d1ccad493f63a0d66e7b8fc  kube-linter-darwin.tar.gz               kube-linter
kube-linter          darwin-arm64 6e3443a8ff8625a9fc31a38682c783988d7559018f7ff707a4f8c77c18c92f14  kube-linter-darwin_arm64.tar.gz         kube-linter
kustomize            linux-amd64  cb9e31198d3f63b44848bd0afc4c8efc56e6cfef9c93a4a39a211940e6decd61  kustomize_v5.8.3_linux_amd64.tar.gz     kustomize
kustomize            linux-arm64  9867b76482cfc6d25b546abc1d2b5a32bd137505aba640649b4b378f64f6d68f  kustomize_v5.8.3_linux_arm64.tar.gz     kustomize
kustomize            darwin-amd64 d08fb85846c3d977f0e2a66e7ff45f1b5264c294685e5e726e1a8bdfe0da8dee  kustomize_v5.8.3_darwin_amd64.tar.gz    kustomize
kustomize            darwin-arm64 4cbb08e209d8fff47cd60bfb6407daaf5ee699f9b9295849a1065024fac2d1ef  kustomize_v5.8.3_darwin_arm64.tar.gz    kustomize
shfmt                linux-amd64  f2492d84c0608cccadabf7b1f94f0b669352f17c5d19ecac5f1418b6835f5e41  shfmt_v3.15.0_linux_amd64              -
shfmt                linux-arm64  80d76b688845a088c186a33842ab92678de473535e8c4a52a8777d0c69bd435a  shfmt_v3.15.0_linux_arm64              -
shfmt                darwin-amd64 443074cbeda9421d3733e33f2600f918f92a0e3386dfd012379a7c933f06e89d  shfmt_v3.15.0_darwin_amd64             -
shfmt                darwin-arm64 f47c095e05b61181986ae2043ff5025b6b7232ac194a75f519ab3f8e364653a9  shfmt_v3.15.0_darwin_arm64             -
'

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"
tools_dir="$root/.tools"
venv="$tools_dir/venv"
requirements="$root/tools/requirements.txt"
work=''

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

detect_platform() {
	local os arch
	case "$(uname -s)" in
	Linux) os=linux ;;
	Darwin) os=darwin ;;
	*) fail "No pinned binary tools for $(uname -s). Use Linux or macOS." ;;
	esac
	case "$(uname -m)" in
	x86_64 | amd64) arch=amd64 ;;
	aarch64 | arm64) arch=arm64 ;;
	*) fail "No pinned binary tools for $(uname -m). Use amd64 or arm64." ;;
	esac
	printf '%s-%s\n' "$os" "$arch"
}

sha256_of() {
	if command -v sha256sum >/dev/null 2>&1; then
		sha256sum "$1" | cut -d ' ' -f 1
	else
		shasum -a 256 "$1" | cut -d ' ' -f 1
	fi
}

install_binary_tool() {
	local tool="$1" sha256="$2" asset="$3" member="$4" work="$5" url actual
	url="$(release_base "$tool")/$asset"
	log "Install $tool from $url"
	curl --fail --silent --show-error --location --retry 3 --output "$work/$asset" "$url"
	actual="$(sha256_of "$work/$asset")"
	if [[ "$actual" != "$sha256" ]]; then
		fail "$asset has SHA-256 $actual, but the pinned value is $sha256."
	fi
	if [[ "$member" == '-' ]]; then
		install -m 0755 "$work/$asset" "$tools_dir/bin/$tool"
	else
		mkdir -p "$work/$tool"
		tar -xzf "$work/$asset" -C "$work/$tool" "$member"
		install -m 0755 "$work/$tool/$member" "$tools_dir/bin/$tool"
	fi
}

install_binary_tools() {
	local platform tool row_platform sha256 asset member count=0
	platform="$(detect_platform)"
	work="$(mktemp -d)"
	trap 'rm -rf "$work"' EXIT
	mkdir -p "$tools_dir/bin"
	while read -r tool row_platform sha256 asset member; do
		[[ -n "$tool" && "$row_platform" == "$platform" ]] || continue
		install_binary_tool "$tool" "$sha256" "$asset" "$member" "$work"
		count=$((count + 1))
	done <<<"$BINARY_TOOLS"
	((count > 0)) || fail "No pinned binary tools for $platform."
}

install_python_tools
install_binary_tools
log "Done. The tools are in $venv/bin and $tools_dir/bin."
