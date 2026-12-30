#!/usr/bin/env bash
# Makes the PDFs in docs/ from the files in this folder. Needs Graphviz and Google Chrome.
set -e
cd "$(dirname "$0")"
for file in diagrams/*.dot; do dot -Tsvg "$file" -o "${file%.dot}.svg"; done
profile=$(mktemp -d)
for file in *.html; do
  google-chrome --headless=new --disable-gpu --no-first-run --user-data-dir="$profile" --allow-file-access-from-files \
    --no-pdf-header-footer --print-to-pdf="../${file%.html}.pdf" "file://$PWD/$file" 2>/dev/null
done
rm -rf "$profile"
