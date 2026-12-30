"""Offline contract checks. Run with python3 -m unittest discover -s docker."""
import http.client
import json
import re
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urlencode

import files
import server


class BridgeTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        self.downloads = root / "Downloads"
        self.downloads.mkdir()
        (root / "index.html").write_text("<script>start()</script>")
        for module, name, value in [(server, "ROOT", root), (files, "ROOT", self.downloads),
                                    (files, "IMPORTS", root / "imports")]:
            change = patch.object(module, name, value)
            change.start()
            self.addCleanup(change.stop)

        self.relay = object.__new__(server.Transport)
        self.relay.ready = threading.Event()
        self.relay.events = server.EventLog()
        self.relay.dispatch = lambda cmd, args: {"result": cmd}
        self.http = server.Server(("127.0.0.1", 0), self.relay)
        self.addCleanup(self.http.server_close)
        thread = threading.Thread(target=self.http.serve_forever, args=(.02,), daemon=True)
        thread.start()
        self.addCleanup(self.http.shutdown)

    def request(self, path, body=None, headers=None):
        client = http.client.HTTPConnection(*self.http.server_address, timeout=3)
        self.addCleanup(client.close)
        defaults = {"Host": server.HOST, "Origin": server.ORIGIN, "X-LFN": "1"}
        if isinstance(body, dict):
            defaults["Content-Type"] = "application/json"
            body = json.dumps(body)
        client.request("GET" if body is None else "POST", path, body, defaults | (headers or {}))
        response = client.getresponse()
        self.headers = response.headers
        data = response.read()
        if response.getheader("Content-Type", "").startswith("application/json"):
            data = json.loads(data)
        return response.status, data

    def test_readiness_and_client_routes(self):
        self.assertEqual(self.request("/api/health")[0], 503)
        self.relay.ready.set()
        self.assertEqual(self.request("/api/health"), (200, {"ready": True}))
        self.assertEqual(self.request("/downloads"), (200, b"<script>start()</script>"))
        self.assertEqual(self.request("/_app/missing.js")[0], 404)

    def test_browser_contract(self):
        command = {"cmd": "get_settings"}
        self.assertEqual(self.request("/api/invoke", command), (200, {"result": "get_settings"}))
        for headers in [{"Host": "localhost"}, {"Origin": "null"}, {"X-LFN": ""}]:
            self.assertEqual(self.request("/api/invoke", command, headers)[0], 403)
        self.assertEqual(self.request("/api/invoke", {"cmd": "open_path_default"}),
                         (400, {"error": "web.unavailable"}))

    def test_browser_commands_are_registered_in_tauri(self):
        library = Path(__file__).resolve().parents[1] / "src-tauri/src/lib.rs"
        handlers = library.read_text().split("tauri::generate_handler![", 1)[1].split("])", 1)[0]
        self.assertFalse(server.COMMANDS.difference(re.findall(r"::(\w+),", handlers)))

    def test_shared_files_and_seek(self):
        path = self.downloads / "two words.txt"
        path.write_bytes(b"012345")
        self.assertEqual(self.request("/files/list")[1]["items"],
                         [{"name": path.name, "directory": False, "preview": True}])
        media = "/files/media?" + urlencode({"path": path})
        self.assertEqual(self.request(media, headers={"Range": "bytes=1-3"}), (206, b"123"))
        self.assertEqual(self.request(media, headers={"Range": "bytes=-2"}), (206, b"45"))
        self.assertEqual(self.request(media, headers={"Range": "bytes=10-"})[0], 416)
        self.assertEqual(self.request("/files/save?name=two+words.txt", {})[0], 409)

    def test_open_downloads_documents_as_attachments_and_keeps_previews_separate(self):
        for name in ("notes #1.pdf", "архив.zip"):
            path = self.downloads / name
            path.write_bytes(b"test data")
            query = "?" + urlencode({"path": path})
            self.assertEqual(self.request("/files/media" + query)[0], 400)
            self.assertEqual(self.request("/files/open" + query), (200, b"test data"))
            self.assertEqual(self.headers.get_content_type(), "application/octet-stream")
            self.assertEqual(self.headers.get_content_disposition(), "attachment")
            self.assertEqual(self.headers.get_filename(), name)
        path = self.downloads / "notes.txt"
        path.write_bytes(b"preview")
        self.assertEqual(self.request("/files/open?" + urlencode({"path": path})), (200, b"preview"))
        self.assertEqual(self.headers.get_content_type(), "text/plain")
        self.assertIsNone(self.headers.get_content_disposition())
        status, imported = self.request("/files/upload?name=import.pdf", b"temporary")
        self.assertEqual(status, 200)
        self.assertEqual(self.request("/files/open?" + urlencode(imported))[0], 400)

    def test_import_and_conversion_keep_existing_files(self):
        status, data = self.request("/files/upload?name=sample.wav", b"sample")
        self.assertEqual(status, 200)
        source = Path(data["path"])
        self.assertTrue(source.is_relative_to(files.IMPORTS))
        self.assertEqual(source.read_bytes(), b"sample")
        existing = self.downloads / "sample_converted.mp3"
        existing.write_bytes(b"keep")
        options = {"input_path": str(source), "output_path": str(source.parent / existing.name)}
        self.relay.call("plugin_command", {"pluginId": "convert", "command": "convert_file",
                                            "args": {"options": options}})
        self.assertEqual(Path(options["output_path"]), self.downloads / "sample_converted (1).mp3")
        self.assertEqual(existing.read_bytes(), b"keep")

    def test_queue_snapshot_after_container_restart(self):
        queue = {"event": "queue-state-update", "payload": []}
        self.relay.events.append(queue)
        status, batch = self.request("/api/events", {"boot": "previous", "cursor": 42})
        self.assertEqual(status, 200)
        self.assertEqual(batch, {"boot": server.BOOT, "cursor": 1, "events": [queue]})

    def test_suspended_tab_recovers_queue_and_unseen_completions_once(self):
        events = self.relay.events
        queue = {"event": "queue-state-update", "payload": [{"id": 2}]}
        done = {"event": "convert-complete", "payload": {"id": 7}}
        recent = {"event": "download-complete", "payload": {"course_name": "test"}}
        events.append({"event": "convert-complete", "payload": {"id": 6}})
        events.append(done)
        events.append(queue)
        for i in range(400):
            events.append({"event": "convert-progress", "payload": {"id": i + 8}})
        events.append(recent)
        status, batch = self.request("/api/events", {"boot": server.BOOT, "cursor": 1})
        self.assertEqual(status, 200)
        self.assertFalse(batch["lostConversions"])
        self.assertEqual(batch["cursor"], 404)
        self.assertEqual([e for e in batch["events"] if e["event"] != "convert-progress"],
                         [done, queue, recent])
        self.assertEqual(events.poll(None, None)["events"], [queue])
        self.assertEqual(events.poll(403, server.BOOT)["events"], [recent])
        current = {"event": "queue-state-update", "payload": []}
        events.append(current)
        self.assertEqual(events.poll(batch["cursor"], server.BOOT)["events"], [current])
        replay = events.poll(1, server.BOOT)["events"]
        self.assertNotIn(queue, replay)
        self.assertEqual(replay.count(current), 1)

    def test_conversion_history_overflow_is_reported_only_to_affected_tabs(self):
        events = self.relay.events
        for i in range(401):
            events.append({"event": "convert-complete", "payload": {"id": i}})
        self.assertTrue(events.poll(0, server.BOOT)["lostConversions"])
        self.assertFalse(events.poll(1, server.BOOT)["lostConversions"])
