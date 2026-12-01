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
    local = ROOT / rel
    remote = f"/var/www/burnhubs/{rel.replace(chr(92), '/')}"
    print(f"Upload {rel}")
    sftp.put(str(local), remote)
sftp.close()
stdin, stdout, stderr = client.exec_command("cd /var/www/burnhubs && pm2 restart burnhubs && sleep 2 && curl -sI http://127.0.0.1/mentions-legales.html | head -5")
print(stdout.read().decode())
print(stderr.read().decode()[-500:])
client.close()
print("OK")
