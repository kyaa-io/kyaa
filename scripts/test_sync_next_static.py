import fnmatch
import hashlib
import json
from pathlib import Path
from subprocess import CompletedProcess
import tempfile
import unittest

from sync_next_static import CACHE_CONTROL, sync


class FakeBucket:
    """Stands in for the `aws` calls the Next static sync makes on one bucket."""

    def __init__(self, objects=None, wrong_type=False):
        self.objects = dict(objects or {})  # key -> (bytes, content type, cache control)
        self.wrong_type = wrong_type
        self.calls = []

    def __call__(self, *args):
        self.calls.append(args[:2])
        if args[:2] == ("s3api", "list-objects-v2"):
            contents = [{"Key": key, "Size": len(body), "ETag": f'"{hashlib.md5(body).hexdigest()}"'}
                        for key, (body, _, _) in self.objects.items()]
            return CompletedProcess(args, 0, json.dumps({"Contents": contents} if contents else {}), "")
        if args[:2] == ("s3api", "head-object"):
            body, kind, cache = self.objects[args[args.index("--key") + 1]]
            return CompletedProcess(args, 0, json.dumps({"ContentType": kind, "CacheControl": cache}), "")
        if args[:2] == ("s3", "cp"):
            stage = Path(args[2])
            includes = [args[i + 1] for i, arg in enumerate(args) if arg == "--include"]
            kind = "text/plain" if self.wrong_type else args[args.index("--content-type") + 1]
            cache = args[args.index("--cache-control") + 1]
            for path in stage.rglob("*"):
                if path.is_file() and any(fnmatch.fnmatch(path.name, pattern) for pattern in includes):
                    self.objects[path.relative_to(stage).as_posix()] = (path.read_bytes(), kind, cache)
            return CompletedProcess(args, 0, "", "")
        raise AssertionError(f"unexpected call {args[:2]}")


class NextStaticSync(unittest.TestCase):
    def tree(self, files):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        for name, body in files.items():
            path = Path(folder.name, name)
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(body)
        return Path(folder.name)

    def test_live_and_release_trees_are_kept_side_by_side(self):
        bucket = FakeBucket()
        live = self.tree({"chunks/a.css": b"old", "build-a/_buildManifest.js": b"m1", "media/f.woff2": b"font"})
        release = self.tree({"chunks/b.css": b"new", "build-b/_buildManifest.js": b"m2", "media/f.woff2": b"font"})
        code, stats = sync("fake", [live, release], bucket)
        self.assertEqual(code, 0)
        self.assertEqual(stats["uploaded"], 5)
        self.assertEqual(sorted(bucket.objects), [
            "_next/static/build-a/_buildManifest.js", "_next/static/build-b/_buildManifest.js",
            "_next/static/chunks/a.css", "_next/static/chunks/b.css", "_next/static/media/f.woff2"])
        self.assertEqual(bucket.objects["_next/static/chunks/b.css"][1:], ("text/css; charset=utf-8", CACHE_CONTROL))
        self.assertEqual(bucket.objects["_next/static/media/f.woff2"][1], "font/woff2")

    def test_same_bytes_are_skipped_and_nothing_is_deleted(self):
        bucket = FakeBucket({"_next/static/chunks/a.css": (b"old", "text/css; charset=utf-8", CACHE_CONTROL),
                             "_next/static/chunks/gone.js": (b"x", "application/javascript; charset=utf-8", CACHE_CONTROL)})
        code, stats = sync("fake", [self.tree({"chunks/a.css": b"old"})], bucket)
        self.assertEqual((code, stats["uploaded"], stats["skipped"]), (0, 0, 1))
        self.assertIn("_next/static/chunks/gone.js", bucket.objects)
        self.assertNotIn(("s3", "cp"), bucket.calls)

    def test_different_bytes_stop_before_any_upload(self):
        bucket = FakeBucket({"_next/static/chunks/a.css": (b"old", "text/css; charset=utf-8", CACHE_CONTROL)})
        code, _ = sync("fake", [self.tree({"chunks/a.css": b"changed", "chunks/new.js": b"js"})], bucket)
        self.assertEqual(code, 1)
        self.assertNotIn(("s3", "cp"), bucket.calls)
        self.assertEqual(bucket.objects["_next/static/chunks/a.css"][0], b"old")

    def test_two_trees_disagreeing_on_one_key_stop(self):
        bucket = FakeBucket()
        code, _ = sync("fake", [self.tree({"chunks/a.js": b"1"}), self.tree({"chunks/a.js": b"2"})], bucket)
        self.assertEqual(code, 1)
        self.assertEqual(bucket.objects, {})

    def test_wrong_headers_after_upload_fail(self):
        code, _ = sync("fake", [self.tree({"chunks/a.js": b"js"})], FakeBucket(wrong_type=True))
        self.assertEqual(code, 1)

    def test_unknown_extension_or_empty_tree_fail(self):
        with self.assertRaises(RuntimeError):
            sync("fake", [self.tree({"chunks/a.exe": b"?"})], FakeBucket())
        with self.assertRaises(RuntimeError):
            sync("fake", [self.tree({})], FakeBucket())


if __name__ == "__main__":
    unittest.main()
