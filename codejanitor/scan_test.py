#!/usr/bin/env python3
import urllib.request, json, sys

def run_scan(repo):
    url = 'http://localhost:8000/api/scan'
    data = json.dumps({'repo_url': repo}).encode('utf-8')
    req = urllib.request.Request(url, data=data, headers={'Content-Type':'application/json'})
    try:
        with urllib.request.urlopen(req, timeout=600) as resp:
            print(resp.read().decode('utf-8'))
    except Exception as e:
        print('ERROR:', e)
        sys.exit(1)

if __name__ == '__main__':
    if len(sys.argv) < 2:
        print('Usage: python scan_test.py owner/repo')
        sys.exit(1)
    run_scan(sys.argv[1])
