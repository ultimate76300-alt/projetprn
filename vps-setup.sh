#!/bin/bash
set -e

echo "🚀 Configuration VPS BurnHubs - Ubuntu 24.04"

# Update system
echo "📦 Mise à jour système..."
sudo apt update && sudo apt upgrade -y

# Install Node.js 20.x
echo "📦 Installation Node.js 20..."
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs git nginx certbot python3-certbot-nginx

# Install PM2
echo "📦 Installation PM2..."
sudo npm install -g pm2

# Create app directory
echo "📁 Création dossier application..."
sudo mkdir -p /var/www/burnhubs
sudo chown -R $USER:$USER /var/www/burnhubs

echo "✅ Système configuré!"
echo ""
echo "Node.js: $(node -v)"
echo "NPM: $(npm -v)"
echo "PM2: $(pm2 -v)"
