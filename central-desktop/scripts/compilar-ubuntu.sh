#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
if [[ -f "$HOME/.cargo/env" ]]; then source "$HOME/.cargo/env"; fi
command -v cargo >/dev/null || { echo 'Rust/Cargo ausente. Siga o README.'; exit 1; }
command -v npm >/dev/null || { echo 'Node/npm ausente. Siga o README.'; exit 1; }
export CARGO_BUILD_JOBS="${CARGO_BUILD_JOBS:-2}"
npm install
npm test
npm audit || echo 'ATENCAO: revise a auditoria antes de publicar.'
npm run linux:build
SAIDA="$(xdg-user-dir DOWNLOAD 2>/dev/null || echo "$HOME/Downloads")/PEC-Eleitoral-Desktop"
mkdir -p "$SAIDA"
find src-tauri/target/release/bundle/deb -maxdepth 1 -type f -name '*.deb' -exec cp -v {} "$SAIDA/" \;
compgen -G "$SAIDA/*.deb" >/dev/null || { echo 'Nenhum pacote DEB encontrado.'; exit 1; }
echo "Pacote(s): $SAIDA"
