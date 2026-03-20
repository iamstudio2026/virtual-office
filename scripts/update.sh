#!/bin/bash

set -e

echo "=========================================="
echo "  Virtual Office - Update Script"
echo "=========================================="

APP_DIR="/opt/virtual-office"

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

log_info() { echo -e "${GREEN}[INFO]${NC} $1"; }
log_warn() { echo -e "${YELLOW}[WARN]${NC} $1"; }
log_error() { echo -e "${RED}[ERROR]${NC} $1"; }

# Stop container
stop_container() {
    log_info "Stopping container..."
    cd $APP_DIR
    docker compose down || docker stop virtual-office
}

# Pull latest
pull_latest() {
    log_info "Pulling latest changes..."
    git pull origin main
}

# Rebuild
rebuild() {
    log_info "Rebuilding Docker image..."
    docker build -t virtual-office:latest .
}

# Start container
start_container() {
    log_info "Starting container..."
    docker compose up -d
}

# Health check
health_check() {
    log_info "Checking health..."
    sleep 5
    if curl -f http://localhost:4321/api/health &> /dev/null; then
        log_info "✅ App is healthy!"
        return 0
    else
        log_error "❌ App is not responding"
        return 1
    fi
}

# Show logs
show_logs() {
    echo ""
    log_info "Recent logs:"
    docker logs --tail 30 virtual-office
}

# Main
main() {
    cd $APP_DIR
    
    log_info "Current version:"
    git log -1 --oneline
    
    stop_container
    pull_latest
    rebuild
    start_container
    
    if health_check; then
        log_info "=========================================="
        log_info "  ✅ Update successful!"
        log_info "=========================================="
    else
        log_error "=========================================="
        log_error "  ❌ Update may have failed"
        log_error "=========================================="
    fi
    
    show_logs
}

main "$@"
