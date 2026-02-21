image := "opencode-reflect-integration:latest"

default:
    just --list --unsorted

# Build the Docker test image via Nix
build-docker:
    nix build .#docker-integration-tests
    docker load < result

# Run all tests inside Docker (NEVER run bun test directly on host)
test: build-docker
    docker run --rm \
        -e OPENCODE_REFLECT_QUEUE_PATH=/tmp/test-queue.json \
        {{image}} \
        bun test

# Run unit tests only
test-unit: build-docker
    docker run --rm \
        -e OPENCODE_REFLECT_QUEUE_PATH=/tmp/test-queue.json \
        {{image}} \
        bun test test/unit/

# Run integration tests only
test-integration: build-docker
    docker run --rm \
        -e OPENCODE_REFLECT_QUEUE_PATH=/tmp/test-queue.json \
        {{image}} \
        bun test test/integration.test.ts

# Type check inside Docker
typecheck: build-docker
    docker run --rm {{image}} bun run typecheck

# Build the plugin (Nix)
build:
    nix build .

# Run tests with coverage report
coverage: build-docker
    docker run --rm \
        -e OPENCODE_REFLECT_QUEUE_PATH=/tmp/test-queue.json \
        {{image}} \
        bun test --coverage

# Build + type check + tests
check: build typecheck test
