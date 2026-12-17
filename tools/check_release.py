"""Review the actual git index. Never print credentials or file contents."""
from pathlib import Path
import hashlib
import io
import re
import struct
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
FORBIDDEN = {"app.json", "route.js", "route.properties", "network.xml", "local.properties",
             "token.js", ".env", "credentials.json", "gradle-wrapper.properties"}
BLOCKED_DIRS = {".local", "dist", "build", ".gradle", "node_modules", "whisper-small",
                "secrets", ".venv", ".idea", ".vscode", ".github"}
EXTENSIONS = {".md", ".txt", ".js", ".mjs", ".py", ".java", ".json", ".gradle",
              ".xml", ".html", ".png", ".properties"}
EXACT = {".gitignore", ".gitattributes", "LICENSE", "server/LICENSE-zepp-opus", "tools/artwork/draw.cjs"}
# Only the individually reviewed simulator exports may bypass the text/PNG checks.
MEDIA = {
    "docs/media/ajustes.png": "53e40382115237e2d040926bf83464b4bc1042ef8b27e0847b5d2af78ab287ab",
    "docs/media/audio.png": "c84b64774ee2a3e3eb64cd293f95dfe86991c4c2d5a85fcf3d0749980b311da4",
    "docs/media/boca.gif": "d81343b592ef99f073671824fabbdc681cd2465328b84229027361565586508c",
    "docs/media/elo.gif": "f8cdfc84c64138bc6116cbec2f96b2eceb15f7582044c7d5d62c8b107b7b05cd",
    "docs/media/texto.png": "a383095b28b52112d835d65a74653b2b4707b0799b28b874a579cae16556535c",
}

PATTERNS = {
    "private-key": rb"-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----",
    "token": rb"(?i)(?:gh[pousr]_|github_pat_|sk-(?:proj-)?|xox[baprs]-|AIza)[a-z0-9_-]{20,}",
    "pair": rb"(?i)(?:bearer\s+|(?:server_key|serverkey|pair|token|secret|password)[\"']?\s*[:=]\s*[\"']?)[a-z0-9_+/=-]{24,}",
    "jwt": rb"eyJ[A-Za-z0-9_-]{12,}\.[a-zA-Z0-9_-]{10,}\.[a-zA-Z0-9_-]{8,}",
    "local-path": rb"(?i)(?:[a-z]:[\\/](?:users|apps|documents|agentes)|/(?:home|Users)/[\w.-]+/)",
    "email": rb"(?i)[\w.+-]+@[\w.-]+\.[a-z]{2,}",
    "vpn-domain": rb"(?i)[a-z0-9-]+\.ts\.net",
}
IP = re.compile(rb"(?<![\d.])(?:\d{1,3}\.){3}\d{1,3}(?![\d.])")
SAFE_IPS = {b"127.0.0.1", b"100.64.0.0", b"100.64.0.1"}


def git(*args):
    return subprocess.check_output(["git", *args], cwd=ROOT)


def inspect(name, data):
    if name in MEDIA:
        if hashlib.sha256(data).hexdigest() != MEDIA[name]:
            yield "mídia diferente da versão revisada"
        return
    p = Path(name)
    if (p.name in FORBIDDEN or BLOCKED_DIRS.intersection(p.parts)
            or (name not in EXACT and p.suffix not in EXTENSIONS)
            or (p.suffix == ".properties" and name != "android/gradle.properties")):
        yield "arquivo fora da lista permitida"
    if p.suffix == ".png":
        if not name.startswith("zepp-app/assets/balance/") or not data.startswith(b"\x89PNG\r\n\x1a\n"):
            yield "imagem inesperada"
            return
        pos = 8
        while pos + 12 <= len(data):
            size, kind = struct.unpack_from(">I4s", data, pos)
            if kind in (b"tEXt", b"zTXt", b"iTXt", b"eXIf"):
                yield "metadados da imagem"
            pos += 12 + size
            if kind == b"IEND":
                if pos != len(data):
                    yield "conteúdo após a imagem"
                return
        yield "PNG incompleto"
        return
    if b"\x00" in data:
        yield "arquivo binário inesperado"
    for label, pattern in PATTERNS.items():
        if re.search(pattern, data):
            yield label
    if set(IP.findall(data)) - SAFE_IPS:
        yield "IP fora da lista de teste"


def main():
    problems = []
    names = []
    rows = [r for r in git("ls-files", "--stage", "-z").split(b"\0") if r]
    query = b"".join(r.split(b" ", 2)[1] + b"\n" for r in rows)
    objects = io.BytesIO(subprocess.check_output(["git", "cat-file", "--batch"], cwd=ROOT, input=query))
    for row in rows:
        meta, raw = row.split(b"\t", 1)
        mode, sha, stage = meta.split()
        name = raw.decode("utf-8")
        names.append(name)
        oid, kind, length = objects.readline().split()
        data = objects.read(int(length))
        if oid != sha or kind != b"blob" or objects.read(1) != b"\n":
            raise ValueError("Objeto Git inválido")
        if mode not in (b"100644", b"100755") or stage != b"0":
            problems.append((name, "tipo ou conflito"))
            continue
        problems.extend((name, label) for label in inspect(name, data))
    for required in (*MEDIA, "docs/elo-0.11.0.html", "LICENSE", "server/LICENSE-zepp-opus", "licenses/Apache-2.0.txt", "CREDITS.md", "README.md"):
        if required not in names:
            problems.append((required, "ausente"))
    for name, label in problems:
        print(f"{name} — {label}")
    print(f"{len(names)} arquivos no índice. {len(problems)} alertas.")
    return int(bool(problems))


if __name__ == "__main__":
    sys.exit(main())
