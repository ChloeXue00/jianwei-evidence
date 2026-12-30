"""Freeze a public archive recheck. No write path back to the product catalog."""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import subprocess
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

from check_sources import CATALOG, ROOT, verify

# A changed catalog must be reviewed before it may define any new request URL.
CATALOG_SHA = '22c2c517eddc4b915e4d07ec25f3b5199ee313019ffa6c348facab8ed72b36f3'
MAX_SIZE = 64_000_000


def now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec='milliseconds')


def digest(raw: bytes) -> str:
    return hashlib.sha256(raw).hexdigest()


def catalog(path: Path = CATALOG) -> list[dict]:
    raw = path.read_bytes()
    if digest(raw) != CATALOG_SHA:
        raise ValueError('公开档案清单已变化。请先人工复核来源、版本与摘要，本次未请求任何地址。')
    rows = json.loads(raw)
    for row in rows:
        url = urlsplit(row['url'])
        if (not re.fullmatch(r'[a-z0-9-]+', row['id']) or url.scheme != 'https'
                or url.username or url.password or url.port or not url.hostname):
            raise ValueError('公开档案标识或链接异常，已停止。')
    return rows


def read_original(path: Path) -> bytes:
    if path.is_symlink() or not path.is_file():
        raise ValueError('缺少原件副本，或目标并非普通文件。')
    if not 0 < path.stat().st_size <= MAX_SIZE:
        raise ValueError('原件为空或超过 64 MB。')
    return path.read_bytes()


def fetch(row: dict) -> tuple[bytes, int]:
    # Never follow redirects, consult local curl configuration or attach credentials.
    # Network URLs must match the pinned catalog, even if called outside the CLI.
    if row not in catalog():
        raise ValueError('请求不在已核对白名单内。')
    out = subprocess.run([
        'curl', '--disable', '--silent', '--show-error', '--proto', '=https',
        '--connect-timeout', '10', '--max-time', '35', '--max-filesize', str(MAX_SIZE),
        '--write-out', '\n%{http_code}', '--url', row['url']
    ], capture_output=True, timeout=40, check=False)
    if out.returncode:
        raise ValueError('公开原件下载失败，curl 返回 ' + str(out.returncode) + '。')
    content, status = out.stdout.rsplit(b'\n', 1)
    code = int(status)
    if code != 200:
        raise ValueError('公开地址返回 HTTP ' + str(code) + '，未跟随跳转或保存错误页。')
    if not 0 < len(content) <= MAX_SIZE:
        raise ValueError('返回文件为空或超过 64 MB。')
    return content, code


def freeze_file(path: Path, data: bytes) -> None:
    # Exclusive creation keeps every observation separate, including repeated pulls.
    with path.open('xb') as handle:
        handle.write(data)
    path.chmod(0o400)


def freeze_json(path: Path, data: dict) -> None:
    freeze_file(path, (json.dumps(data, ensure_ascii=False, indent=2) + '\n').encode())


def attempt(row: dict, batch: Path, cache: Path | None) -> dict:
    item = dict(id=row['id'], source=row['source'], url=row['url'],
                published=row['published'], occurred=row['occurred'],
                originalCapturedAt=row['capturedAt'], originalUpdatedAt=row['updatedAt'],
                expectedSha256=row['sha256'], mode='local' if cache else 'live',
                startedAt=now(), capturedAt=None, http=None, revisionAt=None,
                disposition='error', actionable=True, accepted=False,
                checks={}, sameBytes=False, archivedQuarantine=bool(row.get('quarantined')))
    try:
        if cache:
            content = read_original(cache / row['id'])
        else:
            content, code = fetch(row)
            item.update(http=code, capturedAt=now())
        sha = digest(content)
        item.update(observedSha256=sha, sameBytes=(sha == row['sha256']), bytes=len(content))
        # Unknown bytes are saved only as untrusted artifacts, never published.
        subdir = 'verified' if item['sameBytes'] and not row.get('quarantined') else 'isolated'
        relative = Path(subdir) / row['id']
        freeze_file(batch / relative, content)
        item.update(artifact=str(relative))
        wrong_type = row['format'] == 'PDF' and not content.startswith(b'%PDF-')
        if wrong_type:
            item.update(disposition='isolated', reason='所收文件没有 PDF 文件头。',
                        action='请从发布方重新取得原件，暂不读取本次内容。')
        else:
            result = verify(row, batch / subdir)
            item.update(checks=result.get('checks', {}), excerptMatch=bool(result['ok']))
            if not result['ok'] or result.get('retrievedSha256') != sha:
                # Even a pinned artifact with a parser error must stay unavailable.
                if subdir == 'verified':
                    dest = Path('isolated') / row['id']
                    (batch / relative).rename(batch / dest)
                    item.update(artifact=str(dest))
                item.update(disposition='isolated', reason='页码、公告号、原句或文件解析校验失败。',
                            action='重新核对原页面、公告编号及表头，禁止自动覆盖。')
            elif not item['sameBytes']:
                item.update(disposition='isolated', reason='字节已变化，无法确定正文修订时间。',
                            action='对照原件和新版本。核清变化及公开修订时间前，不用于历史判断。')
            elif row.get('quarantined'):
                item.update(disposition='isolated', reason='原档已标记版本时间不明，保持隔离。',
                            action='须补充当时版本的可靠凭证。', actionable=False)
            else:
                item.update(disposition='verified', reason='原始摘要与指定摘句均一致。',
                            action='保留现有版本。', actionable=False, accepted=True)
    except (ValueError, OSError, subprocess.TimeoutExpired) as exc:
        item.update(reason=str(exc) if isinstance(exc, ValueError) else
                    '请求超时或原件读写失败。', action='核对文件路径、网络及来源状态，再建立新批次。')
    item['finishedAt'] = now()
    freeze_json(batch / 'receipts' / (row['id'] + '.json'), item)
    return item


def run(destination: Path, selected: list[str], cache: Path | None) -> tuple[Path, dict]:
    rows = catalog()
    unknown = set(selected) - {row['id'] for row in rows}
    if unknown:
        raise ValueError('只接受公开清单内的材料标识。')
    dest = destination.expanduser().resolve()
    if dest == ROOT or ROOT in dest.parents:
        raise ValueError('快照目录必须在项目与发布目录之外。')
    if cache and not cache.is_dir():
        raise ValueError('找不到原件目录。')
    dest.mkdir(parents=True, exist_ok=True)
    batch = Path(tempfile.mkdtemp(prefix=datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ-'), dir=dest))
    for subdir in ['verified', 'isolated', 'receipts']:
        (batch / subdir).mkdir(mode=0o700)
    report = dict(startedAt=now(), catalogSha256=CATALOG_SHA, mode='local' if cache else 'live')
    items = [attempt(row, batch, cache) for row in rows if not selected or row['id'] in selected]
    totals = {key: sum(x['disposition'] == key for x in items)
              for key in ['verified', 'isolated', 'error']}
    report.update(finishedAt=now(), items=items, **totals,
                  checks=sum(len(x['checks']) for x in items),
                  sameBytes=sum(x['sameBytes'] for x in items),
                  needsReview=sum(x['actionable'] for x in items))
    freeze_json(batch / 'report.json', report)
    return batch, report


def main() -> int:
    parser = argparse.ArgumentParser(description='复核公开来源并在项目外保留版本快照。')
    source = parser.add_mutually_exclusive_group(required=True)
    source.add_argument('--cache', type=Path, help='按材料标识存放原件的本机目录')
    source.add_argument('--live', action='store_true', help='仅请求原档中的公开地址，不跟随重定向')
    parser.add_argument('--out', required=True, type=Path, help='项目外的快照目录')
    parser.add_argument('--id', action='append', default=[], help='只复核一条，重复此选项可选多条')
    args = parser.parse_args()
    try:
        path, report = run(args.out, args.id, args.cache)
    except (ValueError, OSError) as exc:
        parser.error(str(exc))
    for r in report['items']:
        print(r['id'].ljust(10), r['disposition'], r['reason'])
    print(f"{report['mode']} 总计 {len(report['items'])}，"
          f"原件吻合 {report['sameBytes']}，核查项 {report['checks']}，"
          f"可用 {report['verified']}，隔离 {report['isolated']}，失败 {report['error']}，"
          f"新增待复核 {report['needsReview']}")
    print(path / 'report.json')
    return int(bool(report['needsReview']))


if __name__ == '__main__':
    raise SystemExit(main())
