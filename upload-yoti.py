#!/usr/bin/env python3
import paramiko
from pathlib import Path

HOST = "85.121.4.171"
USER = "root"
PASSWORD = "DVseJkULx04aE1U3OQ"
ROOT = Path(r"C:\Users\Quent\Desktop\fichier pornhub\projetprn-cursor-burnhubs-site-151f")

files = [
    "yoti.js",
    "server.js",
    "env.production",
    "public/js/common.js",
    "public/js/auth.js",
    "public/css/style.css",
    "public/index.html",
    "public/watch.html",
    "public/auth.html",
    "public/profile.html",
    "public/admin.html",
    "public/mentions-legales.html",
    "public/cgu.html",
    "public/confidentialite.html",
    "public/dmca.html",
]

client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
client.connect(HOST, username=USER, password=PASSWORD, timeout=30)
sftp = client.open_sftp()
for rel in files:
    sftp.put(str(ROOT / rel), f"/var/www/burnhubs/{rel}")
    print("ok", rel)
sftp.close()

cmds = r"""
cd /var/www/burnhubs
grep -q 'YOTI_SDK_ID' .env || printf '\nPUBLIC_BASE_URL=http://pornobscur.com\nYOTI_SDK_ID=\nYOTI_API_KEY=\n' >> .env
grep -q 'PUBLIC_BASE_URL' .env || echo 'PUBLIC_BASE_URL=http://pornobscur.com' >> .env
pm2 restart burnhubs
sleep 2
curl -s http://127.0.0.1:3015/api/age/status
echo
curl -s -H 'X-Real-IP: 82.67.219.249' http://127.0.0.1:3015/api/geo
echo
"""
stdin, stdout, stderr = client.exec_command(cmds)
print(stdout.read().decode())
print(stderr.read().decode()[-600:])
client.close()
print("DONE")
