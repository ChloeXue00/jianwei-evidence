"""Check the 26 public extracts. Raw originals are not republished."""
from __future__ import annotations
import argparse
import hashlib
import io
import json
import re
import subprocess
import sys
import unicodedata
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

import pypdf
from bs4 import BeautifulSoup

ROOT = Path(__file__).resolve().parents[1]
CATALOG = ROOT / 'public/evidence.json'
DOCS = ROOT / 'docs'
AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0 Safari/537.36'

def compact(s: str) -> str:
    # Keep minus signs, punctuation, digits and units. Normalize layout only.
    return re.sub(r'[\s\u200b\ufeff]+', '', unicodedata.normalize('NFKC', s))

def fetch(row, cache):
    if cache:
        return (Path(cache)/row['id']).read_bytes(), None
    out = subprocess.run([
        'curl', '--silent', '--show-error', '--fail', '--location', '--proto', '=https',
        '--proto-redir', '=https', '--max-time', '40', '--max-filesize', '64000000',
        '--retry', '1', '--user-agent', AGENT, '--write-out', '\n%{http_code}', row['url']
    ], capture_output=True, timeout=95)
    if out.returncode:
        raise ValueError('curl ' + str(out.returncode))
    raw, status = out.stdout.rsplit(b'\n', 1)
    return raw, int(status)

def verify(row, cache):
    result = dict(id=row['id'])
    try:
        raw, status = fetch(row, cache)
        sha = hashlib.sha256(raw).hexdigest()
        result.update(http=status, retrievedSha256=sha, sameBytes=sha == row['sha256'])
        checks = {}
        if row['format'] == 'PDF':
            pdf = pypdf.PdfReader(io.BytesIO(raw))
            if not raw.startswith(b'%PDF-'):
                raise ValueError('returned file is not a PDF')
            # Do not let a quote from an adjacent filing in a collection satisfy the check.
            needed = {row['page'], 1}
            if row['id'] == 'finaldoc':
                needed = {62, 63}
            if row['id'] == 'lin2':
                needed.add(2)
            needed.update(row.get('alsoPages',[]))
            pages = {n: compact(pdf.pages[n-1].extract_text()) for n in sorted(needed)}
            title_page = pages[62] if row['id']=='finaldoc' else pages[1]
            checks['filingNumber'] = compact(row['number']) in title_page
            if row['id']=='lin2':
                checks['explanation'] = '递延所得税资产' in pages[2] and '税率' in pages[2]
        else:
            try:
                html = raw.decode('utf8')
            except UnicodeDecodeError:
                html = raw.decode('gb18030', errors='replace')
            soup = BeautifulSoup(html, 'lxml')
            body = compact(soup.get_text('\n', strip=True))
            pages = {0: body}
        checks['quotedPage'] = compact(row['quote']) in pages[row.get('page',0)]
        for num, quote in enumerate(row.get('also', []), start=1):
            page = row['alsoPages'][num-1] if 'alsoPages' in row else row.get('page',0)
            checks['additional'+str(num)] = compact(quote) in pages[page]
        result['checks'] = checks
        result['ok'] = all(checks.values())
    except Exception as error:
        result.update(ok=False, error=type(error).__name__+': '+str(error)[:100])
    return result

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--cache', type=Path, help='Optional directory of original responses, named by record id')
    parser.add_argument('--write', action='store_true', help='Write the successful live verification receipt to docs')
    args=parser.parse_args()
    if args.cache and args.write:
        parser.error('Cached runs cannot create live receipts.')
    rows=json.loads(CATALOG.read_text(encoding='utf-8'))
    start=datetime.now(timezone.utc).isoformat(timespec='seconds')
    with ThreadPoolExecutor(max_workers=4) as workers:
        checked=list(workers.map(lambda r: verify(r,args.cache),rows))
    for r in checked:
        print(r['id'].ljust(11), 'OK' if r['ok'] else 'FAIL',r.get('http') or 'cache',
              'same bytes' if r.get('sameBytes') else 'changed or unavailable',
              r.get('error',''),', '.join(k for k,v in r.get('checks',{}).items() if not v))
    passed=sum(r['ok'] for r in checked)
    print(f'{passed}/{len(rows)} materials, {sum(len(r.get("checks",{})) for r in checked)} checks, {sum(r.get("sameBytes",False) for r in checked)} byte matches')
    if passed!=len(rows):
        sys.exit(1)
    if args.write:
        receipt=dict(startedAt=start,finishedAt=datetime.now(timezone.utc).isoformat(timespec='seconds'),
            catalogSha256=hashlib.sha256(CATALOG.read_bytes()).hexdigest(),items=checked)
        (DOCS/'source-check.json').write_text(json.dumps(receipt,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
        labels={'sanhua-order':'三花智控 · 订单传言','seres-yinwang':'赛力斯 · 引望股权','lin-earnings':'林州重机 · 业绩修正','guoke-buyback':'国科微 · 回购期限'}
        lines=['# 公开证据索引','',
            '时间按北京时间列示。页面或文件仅有日期时在当日结束时纳入。公告落款、交易发生与对外可见时间分别记录。详情见 [结构化档案](../public/evidence.json) 和 [联网校验记录](source-check.json)。','',
            '原件由发布方托管。自动核对只去除排版空白并做 Unicode NFKC 归一化，保留数字、标点、负号和单位。PDF 在指定页核对主引文，另核对公告编号及每个补充字段所在的具体页。网页按可读正文核对。网站内容或附加脚本更新可能改变文件指纹。找到摘录不等于已经核实报道中的说法，也无法证明页面最初没有修改过。','']
        for key,label in labels.items():
            lines += ['## '+label,'','| 披露或页面标时 | 编号与来源 | 定位 | 性质与权重 |','|---|---|---|---|']
            for r in rows:
                if r['story']!=key: continue
                url=r['url'].split('#')[0]+('#page='+str(r['page']) if r.get('page') else '')
                tag='仅供审查 · 已隔离' if r.get('quarantined') else r['kind']+' · '+r['grade']
                where=r['location']
                for page in sorted(set(r.get('alsoPages',[]))):
                    where += ' · [补充原文第 '+str(page)+' 页]('+r['url'].split('#')[0]+'#page='+str(page)+')'
                lines += [f"| {r['published']} | [{r['source']} {r.get('number','')}]({url}) | {where} | {tag} |"]
            lines+=['']
        (DOCS/'SOURCES.md').write_text('\n'.join(lines),encoding='utf-8')

if __name__=='__main__':
    main()
