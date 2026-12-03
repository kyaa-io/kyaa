"""Copy one or more extracted `.next/static` trees into the public bucket under `_next/static/`.

CloudFront can then answer /_next/static/* for every kept build, so a page rendered by the
old task still finds its CSS/JS after the new task took over (and the other way round).

Never deletes and never overwrites: a key that already holds the same bytes is skipped,
a key that holds different bytes stops the release before anything is uploaded.
After the upload every new key is listed again and its bytes, Content-Type and
Cache-Control are checked; any mismatch fails the release before ECS is touched.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import tempfile
import time

from check_public_assets import aws, bucket_name
from sync_public_assets import etags

PREFIX = "_next/static/"
CACHE_CONTROL = "public, max-age=31536000, immutable"
TYPES = {
    ".js": "application/javascript; charset=utf-8",
    ".mjs": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json",
    ".map": "application/json",
    ".txt": "text/plain; charset=utf-8",
    ".wasm": "application/wasm",
    ".woff2": "font/woff2",
    ".woff": "font/woff",
    ".ttf": "font/ttf",
    ".otf": "font/otf",
    ".eot": "application/vnd.ms-fontobject",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".avif": "image/avif",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
    ".mp4": "video/mp4",
    ".webm": "video/webm",
}


def local_files(root):
    """Map bucket key -> file path for one extracted static tree."""
    root = Path(root)
    if not root.is_dir() or not any(root.iterdir()):
        raise RuntimeError(f"정적 파일 폴더가 비어 있음: {root}")
    files = {}
    for path in sorted(root.rglob("*")):
        if path.is_symlink():
            raise RuntimeError(f"링크 파일은 올리지 않음: {path}")
        if not path.is_file():
            continue
        if path.suffix.lower() not in TYPES:
            raise RuntimeError(f"Content-Type 을 정하지 않은 확장자: {path}")
        files[PREFIX + path.relative_to(root).as_posix()] = path
    return files


def remote_objects(bucket, call=aws):
    result = call("s3api", "list-objects-v2", "--bucket", bucket, "--prefix", PREFIX, "--output", "json")
    if result.returncode:
        raise RuntimeError(f"목록 읽기 실패: {result.stderr.strip()}")
    body = json.loads(result.stdout or "{}") or {}
    return {item["Key"]: (item["Size"], item["ETag"].strip('"')) for item in body.get("Contents") or []}


def plan(trees, remote):
    """Return (uploads key->path, skipped keys, conflicts) without touching the bucket."""
    uploads, skipped, conflicts = {}, [], []
    for files in trees:
        for key, path in files.items():
            data = path.read_bytes()
            if key in remote:
                size, etag = remote[key]
                (skipped if size == len(data) and etag in etags(data) else conflicts).append(key)
            elif key in uploads:
                if uploads[key].read_bytes() != data:
                    conflicts.append(key)
            else:
                uploads[key] = path
    return uploads, sorted(set(skipped)), sorted(set(conflicts))


def upload(bucket, uploads, call=aws):
    """Upload with `aws s3 cp --recursive`, one call per Content-Type (parallel inside the CLI)."""
    stage = Path(tempfile.mkdtemp(prefix="next-static-"))
    try:
        groups = {}
        for key, path in uploads.items():
            target = stage / key
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(path, target)
            groups.setdefault(TYPES[path.suffix.lower()], set()).add("*" + path.suffix)
        for kind, patterns in sorted(groups.items()):
            includes = [arg for pattern in sorted(patterns) for arg in ("--include", pattern)]
            result = call("s3", "cp", str(stage), f"s3://{bucket}/", "--recursive", "--only-show-errors",
                          "--exclude", "*", *includes, "--content-type", kind, "--cache-control", CACHE_CONTROL)
            if result.returncode:
                raise RuntimeError(f"올리기 실패 ({kind}): {result.stderr.strip()}")
    finally:
        shutil.rmtree(stage, ignore_errors=True)


def verify(bucket, uploads, call=aws):
    """Every new key must hold the local bytes; one key per type must carry its headers."""
    remote = remote_objects(bucket, call)
    wrong = []
    for key, path in uploads.items():
        data = path.read_bytes()
        if key not in remote or remote[key][0] != len(data) or remote[key][1] not in etags(data):
            wrong.append(key)
    sampled = {}
    for key, path in sorted(uploads.items()):
        sampled.setdefault(TYPES[path.suffix.lower()], key)
    for kind, key in sorted(sampled.items()):
        head = call("s3api", "head-object", "--bucket", bucket, "--key", key)
        meta = json.loads(head.stdout) if not head.returncode else {}
        if meta.get("ContentType") != kind or meta.get("CacheControl") != CACHE_CONTROL:
            wrong.append(f"{key} (머리 정보 {meta.get('ContentType')!r} / {meta.get('CacheControl')!r})")
    return wrong


def sync(bucket, roots, call=aws, clock=time.monotonic):
    started = clock()
    trees = [local_files(root) for root in roots]
    uploads, skipped, conflicts = plan(trees, remote_objects(bucket, call))
    if conflicts:
        print(f"::error::같은 이름에 다른 내용이 이미 있음 ({bucket}, {len(conflicts)}개) — 아무것도 올리지 않고 멈춘다. 사람이 확인한다.")
        print("\n".join(conflicts))
        return 1, {}
    size = sum(path.stat().st_size for path in uploads.values())
    if uploads:
        upload(bucket, uploads, call)
        wrong = verify(bucket, uploads, call)
        if wrong:
            print(f"::error::올린 뒤 확인 실패 ({bucket}, {len(wrong)}개) — 태스크를 바꾸지 않는다.")
            print("\n".join(wrong))
            return 1, {}
    stats = {
        "trees": len(trees),
        "files": sum(len(files) for files in trees),
        "uploaded": len(uploads),
        "skipped": len(skipped),
        "uploadedBytes": size,
        "seconds": round(clock() - started, 1),
    }
    print(f"올림 {stats['uploaded']}개 ({size} 바이트), 같은 내용 건너뜀 {stats['skipped']}개, {stats['seconds']}초")
    return 0, stats


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("config", type=Path)
    parser.add_argument("roots", nargs="+", type=Path, help="extracted .next/static folders, live image first")
    args = parser.parse_args()
    code, stats = sync(bucket_name(args.config, strict=True), args.roots)
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if stats and summary:
        with open(summary, "a") as out:
            out.write(f"### Next static publish\n\n```json\n{json.dumps(stats)}\n```\n")
    if stats:
        print(f"::notice title=Next static publish::{json.dumps(stats)}")
    return code


if __name__ == "__main__":
    raise SystemExit(main())
