#!/usr/bin/env bash
# Create docs/adr/NNNN-<slug>.md from template.md with the next free number and today's date.
# Usage: .claude/skills/adr/new-adr.sh "Title of the decision"
set -euo pipefail

if [[ $# -ne 1 || -z "${1// /}" ]]; then
  echo "usage: $0 \"Title of the decision\"" >&2
  exit 2
fi
title=$1

skill_dir=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
adr_dir="$skill_dir/../../../docs/adr"
adr_dir=$(cd "$adr_dir" && pwd)

# Next number: highest NNNN-*.md plus one.
last=0
for f in "$adr_dir"/[0-9][0-9][0-9][0-9]-*.md; do
  [[ -e $f ]] || continue
  n=$((10#$(basename "$f" | cut -c1-4)))
  ((n > last)) && last=$n
done
number=$(printf '%04d' $((last + 1)))

slug=$(printf '%s' "$title" | tr '[:upper:]' '[:lower:]' | sed -E 's/[^a-z0-9]+/-/g; s/^-+//; s/-+$//')
if [[ -z $slug ]]; then
  echo "error: the title gives an empty file name: $title" >&2
  exit 2
fi

out="$adr_dir/$number-$slug.md"
if [[ -e $out ]]; then
  echo "error: $out exists" >&2
  exit 1
fi

# Literal replacement: no sed or pattern syntax, so any title is safe.
replace() {
  local s=$1 pat=$2 rep=$3 result=""
  while [[ $s == *"$pat"* ]]; do
    result+="${s%%"$pat"*}$rep"
    s=${s#*"$pat"}
  done
  printf '%s' "$result$s"
}

content=$(<"$skill_dir/template.md")
content=$(replace "$content" "{NUMBER}" "$number")
content=$(replace "$content" "{DATE}" "$(date +%Y-%m-%d)")
content=$(replace "$content" "{TITLE}" "$title") # last, so the title is kept as typed
printf '%s\n' "$content" >"$out"

echo "$out"
