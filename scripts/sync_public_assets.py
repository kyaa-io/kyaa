"""Upload git-tracked apps/web/public/public-assets files to the target public bucket.

Never deletes and never overwrites: a key that already holds the same bytes is skipped,
a key that holds different bytes fails the release so a person decides which copy wins
(the bucket also holds files the CMS uploaded).
"""
import argparse
import hashlib
import json
from pathlib import Path
import re
import subprocess

from check_public_assets import aws, bucket_name

PUBLIC = "apps/web/public/"
SOURCE = PUBLIC + "public-assets/"
TYPES = {
    ".mp4": "video/mp4",
    ".webm": "video/webm",
    ".webp": "image/webp",
    ".png": "image/png",
    ".json": "application/json",
}
# aws s3 cp/sync split files above 8 MiB into 8 MiB parts; their ETag is md5(part md5s)-N.
PART = 8 * 1024 * 1024


def tracked(root="."):
    listing = subprocess.check_output(["git", "ls-files", "-s", "-z", "--", SOURCE], cwd=root).decode()
    paths = []
    for entry in filter(None, listing.split("\0")):
        mode, _, _, name = entry.split(maxsplit=3)
        if mode != "100644" and mode != "100755":
            raise RuntimeError(f"일반 파일이 아님 (mode {mode}): {name}")
        if Path(name).suffix.lower() not in TYPES:
            raise RuntimeError(f"Content-Type 을 정하지 않은 확장자: {name}")
        paths.append(name)
    return paths


def etags(data):
    whole = hashlib.md5(data).hexdigest()
    parts = [hashlib.md5(data[i:i + PART]).digest() for i in range(0, len(data), PART)]
    multipart = hashlib.md5(b"".join(parts)).hexdigest() + f"-{len(parts)}"
    return {whole, multipart}


def sync(bucket, paths, call=aws, read=lambda path: Path(path).read_bytes()):
    uploaded, skipped, conflicts = [], [], []
    for path in paths:
        key = path[len(PUBLIC):]
        data = read(path)
        head = call("s3api", "head-object", "--bucket", bucket, "--key", key)
        if not head.returncode:
            remote = json.loads(head.stdout)
            if remote["ContentLength"] == len(data) and remote["ETag"].strip('"') in etags(data):
                skipped.append(key)
            else:
                conflicts.append(key)
            continue
        if not re.search(r"\(404\)|NoSuchKey|Not Found", head.stderr):
            raise RuntimeError(f"{key}: {head.stderr.strip()}")
        put = call("s3api", "put-object", "--bucket", bucket, "--key", key, "--body", path,
                   "--content-type", TYPES[Path(path).suffix.lower()])
        if put.returncode or json.loads(put.stdout)["ETag"].strip('"') != hashlib.md5(data).hexdigest():
            raise RuntimeError(f"{key}: 올리기 실패 {put.stderr.strip()}")
        uploaded.append(key)
    if uploaded:
        print("올린 파일 (" + bucket + ")\n" + "\n".join(uploaded))
    if conflicts:
        print(f"::error::같은 이름에 다른 내용이 이미 있음 ({bucket}, {len(conflicts)}개) — 덮어쓰지 않았다. 어느 쪽이 맞는지 사람이 정한다.")
        print("\n".join(conflicts))
    print(f"올림 {len(uploaded)}개, 같은 내용 건너뜀 {len(skipped)}개, 내용 다름 {len(conflicts)}개")
    return bool(conflicts)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("config", type=Path)
    return sync(bucket_name(parser.parse_args().config, strict=True), tracked())


if __name__ == "__main__":
    raise SystemExit(main())
