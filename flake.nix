{
  description = "opencode-reflect - Capture and consolidate learnings from OpenCode sessions";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    flake-utils.url = "github:numtide/flake-utils";

    nix-ai-tools = {
      url = "github:numtide/nix-ai-tools";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  outputs = {
    self,
    nixpkgs,
    flake-utils,
    nix-ai-tools,
  }: let
    homeManagerModule = import ./nix/home-manager-module.nix {inherit self;};
  in
    flake-utils.lib.eachDefaultSystem (system: let
      pkgs = import nixpkgs {inherit system;};
      opencode = nix-ai-tools.packages.${system}.opencode;

      # Phase 1: Fixed-output derivation to fetch bun dependencies
      # Only depends on package.json + bun.lock for cache stability
      offlineCache = pkgs.stdenvNoCC.mkDerivation {
        name = "opencode-reflect-deps-0.1.0";

        src = pkgs.runCommand "opencode-reflect-lock-files" {} ''
          mkdir -p $out
          cp ${./package.json} $out/package.json
          cp ${./bun.lock} $out/bun.lock
        '';

        nativeBuildInputs = [
          pkgs.bun
          pkgs.cacert
        ];

        dontPatchShebangs = true;
        dontFixup = true;

        buildPhase = ''
          export HOME=$TMPDIR
          export BUN_INSTALL_CACHE_DIR=$TMPDIR/.bun-cache
          bun install --frozen-lockfile --no-progress --ignore-scripts
        '';

        installPhase = ''
          mkdir -p $out
          cp -r node_modules $out/
        '';

        outputHashMode = "recursive";
        outputHash = "sha256-mDW2eKkAq8NFT4zeiQy5WHhBjZLj52xyySnFeTANjTg=";
      };

      # Phase 2: Build the plugin using pre-fetched dependencies
      opencode-reflect = pkgs.stdenv.mkDerivation {
        pname = "opencode-reflect";
        version = "0.1.0";

        src = pkgs.lib.cleanSource ./.;

        nativeBuildInputs = [
          pkgs.bun
          pkgs.typescript
        ];

        configurePhase = ''
          export HOME=$TMPDIR

          # Copy pre-fetched node_modules (writable for build tools)
          cp -r ${offlineCache}/node_modules .
          chmod -R +w node_modules
          patchShebangs node_modules
        '';

        buildPhase = ''
          runHook preBuild

          bun build src/index.ts --outdir dist --target bun --format esm
          tsc --emitDeclarationOnly

          cp src/*.md dist/

          runHook postBuild
        '';

        # Tests run in Docker via 'just test' — not in the Nix sandbox.
        # See justfile for test commands.
        doCheck = false;

        installPhase = ''
          runHook preInstall

          mkdir -p $out/lib/opencode-reflect
          cp dist/index.js $out/lib/opencode-reflect/
          cp dist/index.d.ts $out/lib/opencode-reflect/
          cp dist/*.md $out/lib/opencode-reflect/

          # Convenience symlink at top level
          mkdir -p $out/share
          ln -s $out/lib/opencode-reflect/index.js $out/share/opencode-reflect.js

          runHook postInstall
        '';

        meta = with pkgs.lib; {
          description = "Capture and consolidate learnings from OpenCode sessions into AGENTS.md";
          license = licenses.mit;
          platforms = platforms.linux ++ platforms.darwin;
        };
      };

      # Docker image for integration tests
      docker-integration-tests = pkgs.dockerTools.buildLayeredImage {
        name = "opencode-reflect-integration";
        tag = "latest";

        contents = with pkgs; [
          # Runtime
          bun
          git
          opencode
          coreutils
          bash
          cacert
          typescript

          # Plugin build output
          opencode-reflect
        ];

        extraCommands = ''
                    # Copy test files into the image
                    mkdir -p workspace/test workspace/src workspace/.opencode/command
                    cp -r ${./test}/. workspace/test/
                    cp -r ${./src}/. workspace/src/
                    cp ${./package.json} workspace/package.json
                    cp ${./tsconfig.json} workspace/tsconfig.json

                    # Install node_modules (needed for bun-types and other dev deps)
                    cp -r ${offlineCache}/node_modules workspace/node_modules
                    # Remove .bin — shebangs reference /usr/bin/env which doesn't exist in Nix
                    # System tools (tsc, etc.) are provided via PATH instead
                    # chmod first: Nix store dirs/files are read-only; need write on dir to remove it
                    chmod u+w workspace/node_modules
                    chmod -R u+w workspace/node_modules/.bin
                    rm -rf workspace/node_modules/.bin

                    # Copy command prompt files
                    cp ${./src}/*.md workspace/.opencode/command/

                    # Configure OpenCode to load the plugin
                    mkdir -p tmp/.config/opencode
                    cat > tmp/.config/opencode/opencode.json <<EOF
          {
            "plugin": [
              "file://${opencode-reflect}/lib/opencode-reflect/index.js"
            ],
            "model": "anthropic/claude-sonnet-4-5"
          }
          EOF
        '';

        config = {
          Env = [
            "PATH=${pkgs.lib.makeBinPath [pkgs.bun pkgs.git opencode pkgs.coreutils pkgs.bash pkgs.typescript]}"
            "HOME=/tmp"
            "SSL_CERT_FILE=${pkgs.cacert}/etc/ssl/certs/ca-bundle.crt"
            "ANTHROPIC_API_KEY=sk-mock-test-key"
            "OPENCODE_REFLECT_E2E=1"
          ];
          WorkingDir = "/workspace";
        };
      };
    in {
      packages = {
        default = opencode-reflect;
        inherit opencode-reflect docker-integration-tests;
      };

      devShells.default = pkgs.mkShell {
        packages = [
          pkgs.bun
          pkgs.typescript
          opencode
          pkgs.git
          pkgs.just
        ];

        shellHook = ''
          echo "opencode-reflect dev shell"
          echo "  bun $(bun --version) | opencode $(opencode --version) | tsc $(tsc --version)"
          echo ""
          echo "Commands:"
          echo "  bun install    - install deps"
          echo "  bun run build  - build plugin"
          echo "  bun test       - run tests"
          echo "  bun run typecheck - type check"
        '';
      };
    })
    // {
      homeManagerModules = {
        default = homeManagerModule;
        opencode-reflect = homeManagerModule;
      };

      homeModules = self.homeManagerModules;
    };
}
