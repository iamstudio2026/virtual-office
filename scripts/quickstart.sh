#!/bin/bash

set -e

echo "=========================================="
echo "  Virtual Office - Quick Start"
echo "=========================================="

# Check Docker
if ! command -v docker &> /dev/null; then
    echo "❌ Docker is not installed."
    echo "   Install from: https://docs.docker.com/get-docker/"
    exit 1
fi

if ! command -v docker compose &> /dev/null && ! docker compose version &> /dev/null; then
    echo "❌ Docker Compose is not installed."
    echo "   Install from: https://docs.docker.com/compose/install/"
    exit 1
fi

echo "✅ Docker and Docker Compose are installed"

# Check .env
if [ ! -f ".env" ]; then
    echo ""
    echo "📝 Creating .env file from template..."
    cp .env.example .env
    echo ""
    echo "⚠️  Please edit .env and add your API keys:"
    echo "   - OPENAI_API_KEY"
    echo "   - TELEGRAM_BOT_TOKEN"
    echo ""
    read -p "Press Enter when done..."
fi

# Create directories
echo ""
echo "📁 Creating data directories..."
mkdir -p data/products
mkdir -p logs
touch data/products/.gitkeep
touch logs/.gitkeep

# Build and start
echo ""
echo "🐳 Building Docker image..."
docker build -t virtual-office:latest .

echo ""
echo "🚀 Starting Virtual Office..."
docker compose up -d

echo ""
echo "⏳ Waiting for startup..."
sleep 5

# Health check
if curl -f http://localhost:4321/api/health &> /dev/null; then
    echo ""
    echo "=========================================="
    echo "  ✅ Virtual Office is running!"
    echo "=========================================="
    echo ""
    echo "🌐 Dashboard:  http://localhost:4321/dashboard"
    echo "🔧 Admin DB:    http://localhost:4321/admin"
    echo "❤️  Health:     http://localhost:4321/api/health"
    echo ""
    echo "📝 View logs:   docker logs -f virtual-office"
    echo "🛑 Stop:        docker compose down"
    echo ""
else
    echo ""
    echo "❌ Health check failed. View logs:"
    echo "   docker logs virtual-office"
    exit 1
fi
