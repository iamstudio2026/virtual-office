# 🚀 Virtual Office - Deployment Guide

## Prerequisites

- Docker & Docker Compose installed on VPS
- SSH access to your VPS
- GitHub repository (for CI/CD)

---

## Quick Start (Docker Compose)

```bash
# 1. Clone the repository
git clone https://github.com/YOUR_USER/virtual-office.git
cd virtual-office

# 2. Copy and configure environment
cp .env.example .env
nano .env  # Add your API keys

# 3. Start the container
docker compose up -d

# 4. Check logs
docker logs -f virtual-office

# 5. Verify
curl http://localhost:4321/api/health
```

---

## Deploy to VPS (Hostinger)

### Option 1: Manual Deployment

```bash
# SSH into your VPS
ssh user@your-vps-ip

# Install Docker if not installed
curl -fsSL https://get.docker.com | sh

# Clone repository
git clone https://github.com/YOUR_USER/virtual-office.git
cd virtual-office

# Configure environment
cp .env.example .env
nano .env

# Start
docker compose up -d
```

### Option 2: Automated Deploy (SSH)

```bash
# Make deploy script executable
chmod +x scripts/deploy-vps.sh

# Run deploy
./scripts/deploy-vps.sh YOUR_VPS_HOST VPS_USER [SSH_PORT] [SSH_KEY]
```

### Option 3: GitHub Actions (Recommended)

1. Push code to GitHub
2. Add secrets to GitHub:
   - `VPS_HOST` - Your VPS IP
   - `VPS_USER` - SSH username
   - `VPS_PORT` - SSH port (default: 22)
   - `VPS_SSH_KEY` - Private SSH key
   - `DOCKERHUB_USERNAME` - Docker Hub username
   - `DOCKERHUB_TOKEN` - Docker Hub access token

3. Push to main branch - auto-deploys!

---

## Update on VPS

```bash
# SSH into VPS
ssh user@your-vps-ip

# Navigate to app
cd /opt/virtual-office

# Pull and restart
git pull
docker compose down
docker compose up -d
```

Or use the update script:
```bash
./scripts/update.sh
```

---

## Docker Hub Image

Pre-built image available:

```bash
# Pull from Docker Hub
docker pull yourusername/virtual-office:latest

# Run
docker run -d \
  --name virtual-office \
  -p 4321:4321 \
  -e OPENAI_API_KEY=your-key \
  -e TELEGRAM_BOT_TOKEN=your-token \
  -v ./data:/app/data \
  yourusername/virtual-office:latest
```

---

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `OPENAI_API_KEY` | ✅ | OpenAI API key |
| `TELEGRAM_BOT_TOKEN` | ✅ | Telegram bot token |
| `PORT` | ❌ | Server port (default: 4321) |
| `DATABASE_URL` | ❌ | Database path |
| `CTO_MODEL` | ❌ | CTO model (default: gpt-4o) |

---

## Volumes

- `./data` - Database and product files
- Logs are stored in `./logs`

---

## Health Check

```bash
curl http://localhost:4321/api/health
```

Response: `{"status":"ok","timestamp":"..."}`

---

## Troubleshooting

### Container won't start
```bash
docker logs virtual-office
```

### Port already in use
```bash
docker compose down
# Kill any process on port 4321
sudo lsof -i:4321
docker compose up -d
```

### Database issues
```bash
# Reset database
rm -rf data/
docker compose down
docker compose up -d
```

---

## SSL/HTTPS (Production)

Use Nginx as reverse proxy:

```nginx
server {
    listen 80;
    server_name your-domain.com;

    location / {
        proxy_pass http://localhost:4321;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}
```

Then setup Let's Encrypt:
```bash
sudo certbot --nginx -d your-domain.com
```

---

## Support

- Issues: https://github.com/YOUR_USER/virtual-office/issues
- Documentation: See README.md
