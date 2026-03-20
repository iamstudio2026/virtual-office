#!/bin/bash

echo "=========================================="
echo "  Virtual Office - GitHub Setup"
echo "=========================================="

# Check if git is initialized
if [ ! -d ".git" ]; then
    echo "Initializing Git repository..."
    git init
fi

# Check remote
if ! git remote -v | grep -q origin; then
    echo ""
    echo "No remote configured."
    echo "Please create a GitHub repository and add it:"
    echo ""
    echo "  git remote add origin https://github.com/YOUR_USER/virtual-office.git"
    echo ""
    read -p "Enter GitHub repository URL (or press Enter to skip): " repo_url
    
    if [ -n "$repo_url" ]; then
        git remote add origin "$repo_url"
        echo "Remote added!"
    fi
fi

# Create necessary directories
mkdir -p data/products
mkdir -p logs
touch data/products/.gitkeep
touch logs/.gitkeep

# Initialize data gitkeep if not exists
if [ ! -f "data/products/.gitkeep" ]; then
    touch data/products/.gitkeep
fi

echo ""
echo "=========================================="
echo "  Next Steps:"
echo "=========================================="
echo ""
echo "1. Create .env file:"
echo "   cp .env.example .env"
echo ""
echo "2. Add your API keys to .env:"
echo "   - OPENAI_API_KEY"
echo "   - TELEGRAM_BOT_TOKEN"
echo ""
echo "3. Commit and push:"
echo "   git add ."
echo "   git commit -m 'Initial commit'"
echo "   git push -u origin main"
echo ""
echo "4. Setup GitHub Secrets for CI/CD:"
echo "   - VPS_HOST"
echo "   - VPS_USER"
echo "   - VPS_PORT"
echo "   - VPS_SSH_KEY"
echo "   - DOCKERHUB_USERNAME"
echo "   - DOCKERHUB_TOKEN"
echo ""
echo "=========================================="
