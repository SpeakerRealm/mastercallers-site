import importlib.util
import io
import json
from pathlib import Path
from unittest import TestCase, main
from unittest.mock import patch

spec = importlib.util.spec_from_file_location("runner", Path(__file__).parents[1] / "src" / "operate-runner.py")
runner = importlib.util.module_from_spec(spec)
spec.loader.exec_module(runner)


class ProviderTest(TestCase):
    def test_owner_key_and_payload_stay_with_selected_provider(self):
        for name, (url, _) in runner.PROVIDERS.items():
            with self.subTest(name=name), patch.object(runner.urllib.request, "build_opener") as client:
                response = {"content":[{"type":"text","text":"ok"}]} if name == "claude" else {"choices":[{"message":{"content":"ok"}}]}
                client.return_value.open.return_value = io.BytesIO(json.dumps(response).encode())
                result = runner.run({"project":"enrollment", "brief":"my brief", "token":"classroom-ticket"},name,"my-model","owner-only")
                request = client.return_value.open.call_args.args[0]
                self.assertEqual(request.full_url,url)
                self.assertNotIn(b"classroom-ticket",request.data)
                self.assertIn("owner-only",str(request.header_items()))
                self.assertNotIn("owner-only",json.dumps(result))
                self.assertEqual(result["result"],"ok")


if __name__ == "__main__":
    main()
