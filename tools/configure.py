"""Generate local build inputs. Secrets are never arguments or console output."""
import argparse
import ipaddress
import json
from pathlib import Path
import secrets

ROOT = Path(__file__).resolve().parents[1]
NETWORK = ipaddress.ip_network("100.64.0.0/10")


def configure(root, host, app_id, rotate=False):
    address = ipaddress.ip_address(host)
    if address not in NETWORK:
        raise ValueError("Use o IPv4 do servidor na rede Tailscale.")
    if not 0 < app_id < 2**31 or app_id == 1000000:
        raise ValueError("Use um ID próprio do Zepp Developer Console.")
    manifest = json.loads((root / "zepp-app/app.example.json").read_text(encoding="utf-8"))
    manifest["app"]["appId"] = app_id
    endpoint = f"http://{address}:18473"
    pair = secrets.token_hex(32)
    server = secrets.token_hex(32)
    files = {
        ".local/server.token": server,
        "zepp-app/app.json": json.dumps(manifest, ensure_ascii=False, indent=2),
        "zepp-app/app-side/route.js": (
            f"export const ENDPOINT='{endpoint}'\nexport const PAIR='{pair}'\n"
            f"export const SERVER_KEY='{server}'"
        ),
        "android/route.properties": f"origin={endpoint}\npair={pair}\nserverKey={server}",
        "android/src/main/res/xml/network.xml": (
            '<network-security-config>\n'
            '    <base-config cleartextTrafficPermitted="false"/>\n'
            '    <domain-config cleartextTrafficPermitted="true">\n'
            f'        <domain includeSubdomains="false">{address}</domain>\n'
            '    </domain-config>\n'
            '</network-security-config>'
        ),
    }
    if not rotate and any((root / name).exists() for name in files):
        raise FileExistsError("Configuração existente. --rotate cria novas chaves para todos os componentes.")
    for name, content in files.items():
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        with path.open("w" if rotate else "x", encoding="utf-8", newline="\n") as f:
            path.chmod(0o600)
            f.write(content + "\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--server", required=True, help="IPv4 do servidor no Tailscale")
    parser.add_argument("--app-id", type=int, required=True, help="ID próprio do app Zepp")
    parser.add_argument("--rotate", action="store_true", help="Substituir a configuração e gerar novas chaves")
    args = parser.parse_args()
    try:
        configure(ROOT, args.server, args.app_id, args.rotate)
    except (ValueError, OSError) as exc:
        parser.error(str(exc))
    print("Arquivos locais gerados. Guarde as chaves e os pacotes compilados em privado.")
