.PHONY: native wasm check evaluate site test-web

native:
	cargo build --release --locked

wasm:
	cargo build --release --locked --target-dir target/browser --target wasm32-unknown-unknown
	mkdir -p web/static
	cp target/browser/wasm32-unknown-unknown/release/glitchpit.wasm web/static/sim.wasm

check: native wasm
	cargo fmt --check
	cargo clippy --locked -- -D warnings
	uv run ruff check .
	uv run ty check
	uv run python -m unittest discover -v
	uv run python parity.py

evaluate: native
	uv run python evaluate.py

site: wasm
	cd web && bun install --frozen-lockfile
	cd web && bun run check
	cd web && bun run build
	cd web && node offline.mjs

test-web: site
	cd web && bun run test
