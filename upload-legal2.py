#!/usr/bin/env python3
import paramiko
from pathlib import Path

HOST = "85.121.4.171"
USER = "root"
PASSWORD = "DVseJkULx04aE1U3OQ"
ROOT = Path(r"C:\Users\Quent\Desktop\fichier pornhub\projetprn-cursor-burnhubs-site-151f")

files = [
    "public/mentions-legales.html",
    "public/cgu.html",
    "public/confidentialite.html",
    "public/css/style.css",
    "public/js/common.js",
    "server.js",
]

client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
client.connect(HOST, username=USER, password=PASSWORD, timeout=30)
sftp = client.open_sftp()
for rel in files:
    sftp.put(str(ROOT / rel), f"/var/www/burnhubs/{rel}")
    print("ok", rel)
sftp.close()
stdin, stdout, stderr = client.exec_command(
    "cd /var/www/burnhubs && pm2 restart burnhubs && sleep 2 && curl -s http://127.0.0.1:3015/api/geo"
)
print(stdout.read().decode())
print(stderr.read().decode()[-400:])
client.close()
