#!/usr/bin/env python3
import paramiko
import time

HOST = "85.121.4.171"
USER = "root"
PASSWORD = "DVseJkULx04aE1U3OQ"

# Non-interactive certbot with nginx plugin
# Use --register-unsafely-without-email OR a real email
script = r"""
set -e
export DEBIAN_FRONTEND=noninteractive

echo '=== Install certbot ==='
apt-get update -y
apt-get install -y certbot python3-certbot-nginx

echo '=== Ensure nginx config ready ==='
cat > /etc/nginx/sites-available/burnhubs << 'NGINX'
server {
    listen 80 default_server;
    listen [::]:80 default_server;
    server_name pornobscur.com www.pornobscur.com pornobscur.fr www.pornobscur.fr 85.121.4.171 _;

    location / {
        proxy_pass http://127.0.0.1:3015;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_cache_bypass $http_upgrade;
        proxy_read_timeout 300s;
        proxy_connect_timeout 75s;
    }

    client_max_body_size 50M;
}
NGINX

ln -sf /etc/nginx/sites-available/burnhubs /etc/nginx/sites-enabled/burnhubs
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl reload nginx

echo '=== Request SSL certificates ==='
certbot --nginx \
  -d pornobscur.com \
  -d www.pornobscur.com \
  -d pornobscur.fr \
  -d www.pornobscur.fr \
  --non-interactive \
  --agree-tos \
  --email desyntoxs@gmail.com \
  --redirect \
  --keep-until-expiring

echo '=== Update app PUBLIC_BASE_URL to https ==='
cd /var/www/burnhubs
if grep -q '^PUBLIC_BASE_URL=' .env; then
  sed -i 's|^PUBLIC_BASE_URL=.*|PUBLIC_BASE_URL=https://pornobscur.com|' .env
else
  echo 'PUBLIC_BASE_URL=https://pornobscur.com' >> .env
fi

# Secure session cookie behind HTTPS
if grep -q '^COOKIE_SECURE=' .env; then
  sed -i 's|^COOKIE_SECURE=.*|COOKIE_SECURE=1|' .env
else
  echo 'COOKIE_SECURE=1' >> .env
fi

pm2 restart burnhubs || true
sleep 2

echo '=== Test HTTPS ==='
curl -sI https://pornobscur.com | head -10
echo
curl -sI http://pornobscur.com | head -10
echo
echo DONE_SSL
"""

client = paramiko.SSHClient()
client.set_missing_host_key_policy(paramiko.AutoAddPolicy())
client.connect(HOST, username=USER, password=PASSWORD, timeout=30)

# Run with a long timeout
stdin, stdout, stderr = client.exec_command(script, timeout=300)
out = stdout.read().decode("utf-8", errors="replace")
err = stderr.read().decode("utf-8", errors="replace")
print(out[-5000:])
if err.strip():
    print("--- STDERR ---")
    print(err[-3000:])
client.close()
