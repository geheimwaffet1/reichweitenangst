#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

echo "==> Checking JS syntax"
for file in js/*.js; do
  node --check "$file"
done

echo "==> Running Node domain tests"
node --test test/*.test.mjs

echo "==> Running Ruby pipeline tests"
ruby test/build_data_test.rb

echo "==> Checking HTML pages for local-only scripts"
ruby -e '
  errors = []
  Dir.glob("*.html").sort.each do |path|
    content = File.read(path, encoding: "utf-8")
    content.scan(/<script\b[^>]*\bsrc=["'\''](https?:\/\/[^"'\'']+)["'\'']/i) do |url,|
      errors << "#{path}: external script not allowed (#{url})"
    end
  end
  unless errors.empty?
    warn errors.join("\n")
    exit 1
  end
'

echo "==> Verifying data/ev-models.json schema"
ruby -e '
  require "json"
  require_relative "scripts/build-data"
  data = JSON.parse(File.read("data/ev-models.json", encoding: "utf-8"))
  expected = EvDataPipeline::FIELDS
  abort "Schema mismatch: expected #{expected.inspect}, got #{data["fields"].inspect}" unless data["fields"] == expected
  rows = data["data"]
  abort "Expected non-empty data array" unless rows.is_a?(Array) && !rows.empty?
  bad = rows.each_with_index.find { |row, _| !row.is_a?(Array) || row.length != expected.length }
  abort "Row #{bad[1]} has #{bad[0].length} fields (expected #{expected.length})" if bad
  puts "ev-models.json OK (#{rows.length} Fahrzeugvarianten, #{expected.length} fields)"
'

echo "All checks passed."
