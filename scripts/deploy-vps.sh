#!/bin/bash

set -e

echo "=========================================="
echo "  Virtual Office - VPS Deployment Script"
echo "=========================================="

# Configuration
VPS_HOST=${1:-""}
VPS_USER=${2:-""}
VPS_PORT=${3:-22}
SSH_KEY=${4:-""}
APP_DIR="/opt/virtual-office"
REGISTRY="ghcr.io"

# Colors
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m'

log_info() { echo -e "${GREEN}[INFO]${NC} $1"; }
log_warn() { echo -e "${YELLOW}[WARN]${NC} $1"; }
log_error() { echo -e "${RED}[ERROR]${NC} $1"; }

# Check requirements
check_requirements() {
    log_info "Checking requirements..."
    
    if [ -z "$VPS_HOST" ]; then
        log_error "VPS_HOST is required"
        exit 1
    fi
    
    if [ -z "$VPS_USER" ]; then
        log_error "VPS_USER is required"
        exit 1
    fi
    
    if ! command -v ssh &> /dev/null; then
        log_error "ssh is required"
        exit 1
    fi
    
    if ! command -v scp &> /dev/null; then
        log_error "scp is required"
        exit 1
    fi
    
    log_info "All requirements met"
}

# Setup SSH
setup_ssh() {
    log_info "Setting up SSH..."
    
    if [ -n "$SSH_KEY" ]; then
        echo "$SSH_KEY" > /tmp/deploy_key
        chmod 600 /tmp/deploy_key
        SSH_OPTS="-i /tmp/deploy_key -o StrictHostKeyChecking=no"
    else
        SSH_OPTS="-o StrictHostKeyChecking=no"
    fi
    
    SSH_CMD="ssh $SSH_OPTS -p $VPS_PORT"
    SCP_CMD="scp $SSH_OPTS -P $VPS_PORT"
    
    log_info "SSH configured"
}

# Install Docker on VPS
install_docker() {
    log_info "Checking Docker on VPS..."
    
    if $SSH_CMD $VPS_USER@$VPS_HOST "docker --version" &> /dev/null; then
        log_info "Docker is installed"
    else
        log_warn "Docker not found. Installing..."
        $SSH_CMD $VPS_USER@$VPS_HOST "curl -fsSL https://get.docker.com | sh"
        $SSH_CMD $VPS_USER@$VPS_HOST "sudo usermod -aG docker $VPS_USER"
        log_info "Docker installed"
    fi
    
    if $SSH_CMD $VPS_USER@$VPS_HOST "docker compose version" &> /dev/null; then
        log_info "Docker Compose is installed"
    else
        log_warn "Docker Compose not found. Installing..."
        $SSH_CMD $VPS_USER@$VPS_HOST "sudo curl -L \"https://github.com/docker/compose/releases/latest/download/docker-compose-$(uname -s)-$(uname -m)\" -o /usr/local/bin/docker-compose"
        $SSH_CMD $VPS_USER@$VPS_HOST "sudo chmod +x /usr/local/bin/docker-compose"
        log_info "Docker Compose installed"
    fi
}

# Create app directory
create_directory() {
    log_info "Creating app directory..."
    
    $SSH_CMD $VPS_USER@$VPS_HOST "mkdir -p $APP_DIR"
    $SSH_CMD $VPS_USER@$VPS_HOST "mkdir -p $APP_DIR/data/products"
    
    log_info "Directory created: $APP_DIR"
}

# Deploy files
deploy_files() {
    log_info "Deploying files..."
    
    # Create temp directory
    TEMP_DIR=$(mktemp -d)
    
    # Copy files
    cp docker-compose.yml "$TEMP_DIR/"
    cp Dockerfile "$TEMP_DIR/"
    cp -r src "$TEMP_DIR/" 2>/dev/null || true
    cp package*.json "$TEMP_DIR/"
    cp tsconfig.json "$TEMP_DIR/" 2>/dev/null || true
    cp -r data "$TEMP_DIR/" 2>/dev/null || mkdir -p "$TEMP_DIR/data/products"
    
    # Upload
    $SCP_CMD -r "$TEMP_DIR"/* $VPS_USER@$VPS_HOST:$APP_DIR/
    
    # Cleanup
    rm -rf "$TEMP_DIR"
    
    log_info "Files deployed"
}

# Build Docker image
build_image() {
    log_info "Building Docker image..."
    
    $SSH_CMD $VPS_USER@$VPS_HOST "cd $APP_DIR && docker build -t virtual-office:latest ."
    
    log_info "Image built: virtual-office:latest"
}

# Pull latest image
pull_image() {
    log_info "Pulling latest image..."
    
    if $SSH_CMD $VPS_USER@$VPS_HOST "docker pull $REGISTRY/$(git remote get-url origin | sed 's/.*\///' | sed 's/\.git//'):latest" &> /dev/null; then
        log_info "Image pulled from registry"
    else
        log_warn "Could not pull from registry. Building locally..."
        build_image
    fi
}

# Stop old container
stop_container() {
    log_info "Stopping old container..."
    
    $SSH_CMD $VPS_USER@$VPS_HOST "cd $APP_DIR && docker compose down 2>/dev/null || docker stop virtual-office 2>/dev/null || true"
    
    log_info "Old container stopped"
}

# Start new container
start_container() {
    log_info "Starting new container..."
    
    # Create .env if not exists
    $SSH_CMD $VPS_USER@$VPS_HOST "cd $APP_DIR && \
        if [ ! -f .env ]; then \
            touch .env; \
        fi"
    
    $SSH_CMD $VPS_USER@$VPS_HOST "cd $APP_DIR && docker compose up -d"
    
    log_info "Container started"
}

# Health check
health_check() {
    log_info "Performing health check..."
    
    for i in {1..10}; do
        if $SSH_CMD $VPS_USER@$VPS_HOST "curl -f http://localhost:4321/api/health" &> /dev/null; then
            log_info "✅ Health check passed!"
            return 0
        fi
        log_info "Waiting for app to start... ($i/10)"
        sleep 2
    done
    
    log_error "Health check failed!"
    return 1
}

# Show logs
show_logs() {
    log_info "Recent logs:"
    $SSH_CMD $VPS_USER@$VPS_HOST "docker logs --tail 20 virtual-office 2>&1 || true"
}

# Main execution
main() {
    check_requirements
    setup_ssh
    install_docker
    create_directory
    deploy_files
    stop_container
    pull_image
    start_container
    
    if health_check; then
        log_info "=========================================="
        log_info "  ✅ Deployment successful!"
        log_info "=========================================="
        show_logs
    else
        log_error "=========================================="
        log_error "  ❌ Deployment failed!"
        log_error "=========================================="
        show_logs
        exit 1
    fi
    
    # Cleanup
    rm -f /tmp/deploy_key 2>/dev/null
}

main "$@"
