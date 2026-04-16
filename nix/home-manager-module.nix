{self}: {
  lib,
  config,
  pkgs,
  namespace ? "internal",
  ...
}: let
  cfg = config.${namespace}.programs.opencode-extensions.opencode-reflect;
in {
  _class = "homeManager";

  options.${namespace}.programs.opencode-extensions.opencode-reflect = {
    enable = lib.mkEnableOption "Enable opencode-reflect";

    package = lib.mkOption {
      type = lib.types.package;
      default = self.packages.${pkgs.stdenv.hostPlatform.system}.opencode-reflect;
      description = "The opencode-reflect package to use";
    };
  };

  config = lib.mkIf cfg.enable {
    programs.opencode.settings.plugin = ["${cfg.package}/lib/opencode-reflect/index.js"];

    xdg.configFile = let
      packageDir = "${cfg.package}/lib/opencode-reflect";
      packageFiles = builtins.readDir packageDir;
    in
      lib.mapAttrs'
      (name: _:
        lib.nameValuePair "opencode/command/${name}" {
          source = "${packageDir}/${name}";
        })
      (lib.filterAttrs (name: type: type == "regular" && lib.hasSuffix ".md" name) packageFiles);
  };
}
