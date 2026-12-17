import json
import tempfile
import unittest
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
from configure import configure


class Configuration(unittest.TestCase):
    def test_local_inputs(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            template = "zepp-app/app.example.json"
            (root / "zepp-app").mkdir()
            (root / template).write_bytes((ROOT / template).read_bytes())
            for host, app in [("127.0.0.1", 5), ("example.org", 5), ("100.64.0.1", 0)]:
                with self.assertRaises(ValueError):
                    configure(root, host, app)
            configure(root, "100.64.0.1", 1234567)
            key = (root / ".local/server.token").read_text().strip()
            self.assertEqual(len(key), 64)
            props = dict(line.split("=",1) for line in (root / "android/route.properties").read_text().splitlines())
            self.assertNotEqual(props["pair"], key)
            self.assertEqual(props["serverKey"], key)
            route = (root / "zepp-app/app-side/route.js").read_text()
            for value in props.values():
                self.assertIn(value, route)
            self.assertEqual(json.loads((root / "zepp-app/app.json").read_text(encoding="utf-8"))["app"]["appId"],1234567)
            with self.assertRaises(FileExistsError):
                configure(root, "100.64.0.1", 1234567)
            configure(root, "100.64.0.1", 1234567, rotate=True)
            self.assertNotEqual(key, (root / ".local/server.token").read_text().strip())


if __name__ == "__main__":
    unittest.main()
