#!/usr/bin/env python3
import paramiko
from pathlib import Path

HOST = "85.121.4.171"
USER = "root"
PASSWORD = "DVseJkULx04aE1U3OQ"
LOCAL = Path(r"C:\Users\Quent\Desktop\fichier pornhub\projetprn-cursor-burnhubs-site-151f\public\assets")
REMOTE = "/var/www/burnhubs/public/assets"
HTML = Path(r"C:\Users\Quent\Desktop\fichier pornhub\projetprn-cursor-burnhubs-site-151f\public")

files = [
    (LOCAL / "logo-full.png", f"{REMOTE}/logo-full.png"),
    (LOCAL / "logo-bh.png", f"{REMOTE}/logo-bh.png"),
    (LOCAL / "favicon.png", f"{REMOTE}/favicon.png"),
]
for name in ["index.html", "watch.html", "auth.html", "profile.html", "admin.html"]:
    files.append((HTML / name, f"/var/www/burnhubs/public/{name}"))

client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
client.connect(HOST, username=USER, password=PASSWORD, timeout=30)
sftp = client.open_sftp()
for local, remote in files:
    print(f"Upload {local.name} -> {remote}")
    sftp.put(str(local), remote)
sftp.close()
client.close()
print("OK logos uploads")
