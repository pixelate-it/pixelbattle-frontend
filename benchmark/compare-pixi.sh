#!/usr/bin/env bash
# Run from the frontend root with installed dependencies and generated protocol.
# Export two immutable source trees. Never switch branches or change their code.
set -euo pipefail

root=$PWD
output=${1:-$(mktemp -d)}
mkdir -p "$output"
output=$(realpath "$output")

compare_pixi_revision() (
    revision=$1
    name=$2
    tree=$(mktemp -d)
    trap 'rm -rf -- "$tree"' EXIT

    git archive "$revision" | tar -x -C "$tree"
    cp vite.config.ts "$tree/"
    cp benchmark/{run.mjs,scene.js,index.html,planar-checks.js} "$tree/benchmark/"
    cp -R src/proto/generated "$tree/src/proto/"

    for module in proto shared i18n; do
        pin=$(git rev-parse "$revision:$module")
        git -C "$module" archive "$pin" | tar -x -C "$tree/$module"
    done

    ln -s "$root/node_modules" "$tree/node_modules"
    if [[ -f .env ]]; then
        grep "^VITE_" .env > "$tree/.env" || true
    fi

    cd "$tree"
    sed -i 's|@classes/Point|pixi.js|' benchmark/scene.js benchmark/planar-checks.js

    # The unmodified original predates the context recovery checks.
    if [[ "$name" == pixi-original ]]; then
        sed -i '/Keep correctness checks/,/^    app.destroy();/c\    app.destroy();' benchmark/scene.js
    fi

    export VITE_RENDERER=pixi
    node_modules/.bin/vite build > "$output/$name.log"
    node benchmark/run.mjs > "$output/$name.json"
)

compare_pixi_revision 4d7eb8d pixi-original
compare_pixi_revision 593ae4c8aba1110d863da7b80ac000a7ce347af2 pixi-optimized
echo "Results in $output"
