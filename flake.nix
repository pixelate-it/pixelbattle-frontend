{
    description = "Development environment for Pixel Battle (frontend)";

    inputs = {
        nixpkgs.url = "github:nixos/nixpkgs/nixos-26.11";
        flake-utils.url = "github:numtide/flake-utils";
    };

    outputs = { self, nixpkgs, flake-utils }:
        flake-utils.lib.eachDefaultSystem (system:
            let
                pkgs = import nixpkgs {
                    inherit system;
                };
            in
            {
                devShells.default = pkgs.mkShell {
                    packages = with pkgs; [
                        nodejs_26
                        yarn
                        buf
                    ];
                };
            }
        );
}
