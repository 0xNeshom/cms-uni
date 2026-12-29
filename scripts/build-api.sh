#!/bin/sh
set -eu

if command -v dotnet >/dev/null 2>&1 && dotnet --list-sdks | grep -q '^10\.0\.'; then
    sdk=dotnet
else
    installer=$(mktemp)
    trap 'rm -f "$installer"' EXIT
    curl -fsSL --retry 3 https://dot.net/v1/dotnet-install.sh -o "$installer"
    bash "$installer" --channel 10.0 --install-dir "$PWD/.dotnet"
    sdk=./.dotnet/dotnet
fi

"$sdk" publish Cms.Api.csproj --configuration Release --runtime linux-x64 --self-contained true --output out
test -x out/Cms.Api
