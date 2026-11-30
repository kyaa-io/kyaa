import hashlib
import json
import os
from pathlib import Path
import subprocess
from subprocess import CompletedProcess
import tempfile
import unittest

from check_public_assets import check
from sync_public_assets import PART, sync, tracked


class FakeBucket:
    """Stands in for `aws s3api` head-object/put-object/delete-object on one bucket."""

    def __init__(self, objects=None):
        self.objects = dict(objects or {})
        self.calls = []

    def __call__(self, *args):
        self.calls.append(args[1])
        option = dict(zip(args[2::2], args[3::2]))
        key = option["--key"]
        if args[1] == "head-object":
            if key not in self.objects:
                return CompletedProcess(args, 254, "", "An error occurred (404) when calling the HeadObject operation: Not Found")
            body, kind = self.objects[key]
            etag = getattr(body, "etag", None) or hashlib.md5(body).hexdigest()
            return CompletedProcess(args, 0, json.dumps({"ContentLength": len(body), "ETag": f'"{etag}"', "ContentType": kind}), "")
        if args[1] == "put-object":
            body = Path(option["--body"]).read_bytes()
            self.objects[key] = (body, option["--content-type"])
            return CompletedProcess(args, 0, json.dumps({"ETag": f'"{hashlib.md5(body).hexdigest()}"'}), "")
        raise AssertionError(f"unexpected call {args[1]}")


class Multipart(bytes):
    etag = None


class AssetSync(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        previous = os.getcwd()
        os.chdir(folder.name)
        self.addCleanup(os.chdir, previous)
        self.root = Path("apps/web/public/public-assets/cms-assets/chemi/video")
        self.root.mkdir(parents=True)

    def write(self, name, body):
        path = self.root / name
        path.write_bytes(body)
        return path.as_posix()

    def test_new_file_is_uploaded_with_its_content_type(self):
        bucket = FakeBucket()
        paths = [self.write("loop.mp4", b"mp4"), self.write("loop.webm", b"webm"), self.write("cover.webp", b"webp")]
        self.assertFalse(sync("fake", paths, bucket))
        self.assertEqual(bucket.objects["public-assets/cms-assets/chemi/video/loop.mp4"], (b"mp4", "video/mp4"))
        self.assertEqual(bucket.objects["public-assets/cms-assets/chemi/video/loop.webm"], (b"webm", "video/webm"))
        self.assertEqual(bucket.objects["public-assets/cms-assets/chemi/video/cover.webp"], (b"webp", "image/webp"))
        # Right after the upload the strict check can see every key.
        self.assertFalse(check("fake", sorted(bucket.objects), bucket, strict=True))

    def test_same_key_same_content_is_skipped(self):
        bucket = FakeBucket({"public-assets/cms-assets/chemi/video/loop.mp4": (b"mp4", "video/mp4")})
        self.assertFalse(sync("fake", [self.write("loop.mp4", b"mp4")], bucket))
        self.assertEqual(bucket.calls, ["head-object"])

    def test_same_content_uploaded_in_parts_is_skipped(self):
        body = b"x" * (PART + 1)
        remote = Multipart(body)
        remote.etag = hashlib.md5(hashlib.md5(body[:PART]).digest() + hashlib.md5(body[PART:]).digest()).hexdigest() + "-2"
        bucket = FakeBucket({"public-assets/cms-assets/chemi/video/big.mp4": (remote, "video/mp4")})
        self.assertFalse(sync("fake", [self.write("big.mp4", body)], bucket))
        self.assertEqual(bucket.calls, ["head-object"])

    def test_same_key_different_content_fails_without_overwriting(self):
        key = "public-assets/cms-assets/chemi/video/loop.mp4"
        bucket = FakeBucket({key: (b"cms", "video/mp4")})
        new = self.write("new.mp4", b"new")
        self.assertTrue(sync("fake", [self.write("loop.mp4", b"mp4"), new], bucket))
        self.assertEqual(bucket.objects[key], (b"cms", "video/mp4"))
        # Other new files still go up; only the conflicting key is held back.
        self.assertIn("public-assets/cms-assets/chemi/video/new.mp4", bucket.objects)

    def test_nothing_is_deleted(self):
        bucket = FakeBucket({"public-assets/cms-assets/upload/by-cms.webp": (b"cms", "image/webp")})
        self.assertFalse(sync("fake", [self.write("loop.mp4", b"mp4")], bucket))
        self.assertIn("public-assets/cms-assets/upload/by-cms.webp", bucket.objects)
        self.assertNotIn("delete-object", bucket.calls)

    def test_denied_head_fails_instead_of_uploading(self):
        def denied(*args):
            return CompletedProcess(args, 254, "", "An error occurred (403) when calling the HeadObject operation: Forbidden")
        with self.assertRaises(RuntimeError):
            sync("fake", [self.write("loop.mp4", b"mp4")], denied)

    def test_strict_check_fails_on_denied(self):
        def head(*args):
            error = {"present": "", "hidden": "(403)"}[args[-1]]
            return CompletedProcess(args, int(bool(error)), "", error)
        self.assertFalse(check("fake", ["present", "hidden"], head))
        self.assertTrue(check("fake", ["present", "hidden"], head, strict=True))

    def test_only_tracked_regular_files_with_known_types(self):
        subprocess.run(["git", "init", "-q"], check=True)
        self.write("loop.mp4", b"mp4")
        self.write("untracked.webm", b"webm")
        subprocess.run(["git", "add", "apps/web/public/public-assets/cms-assets/chemi/video/loop.mp4"], check=True)
        self.assertEqual(tracked(), ["apps/web/public/public-assets/cms-assets/chemi/video/loop.mp4"])
        (self.root / "link.mp4").symlink_to("loop.mp4")
        subprocess.run(["git", "add", "apps/web/public/public-assets/cms-assets/chemi/video/link.mp4"], check=True)
        with self.assertRaisesRegex(RuntimeError, "120000"):
            tracked()
        subprocess.run(["git", "rm", "-q", "--cached", "apps/web/public/public-assets/cms-assets/chemi/video/link.mp4"], check=True)
        self.write("notes.txt", b"x")
        subprocess.run(["git", "add", "apps/web/public/public-assets/cms-assets/chemi/video/notes.txt"], check=True)
        with self.assertRaisesRegex(RuntimeError, "notes.txt"):
            tracked()


if __name__ == "__main__":
    unittest.main()
