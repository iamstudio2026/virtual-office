.PHONY: help build up down restart logs health clean install update deploy

# Variables
APP_NAME := virtual-office
PORT := 4321

help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | sort | awk 'BEGIN {FS = ":.*?## "}; {printf "\033[36m%-15s\033[0m %s\n", $$1, $$2}'

install: ## Install dependencies
	npm install

build: ## Build TypeScript
	npm run build

start: ## Start development server
	npm start

dev: build start ## Build and start

# Docker commands
docker-build: ## Build Docker image
	docker build -t $(APP_NAME):latest .

docker-up: ## Start Docker containers
	docker compose up -d

docker-down: ## Stop Docker containers
	docker compose down

docker-restart: docker-down docker-up ## Restart Docker containers

docker-logs: ## View Docker logs
	docker logs -f $(APP_NAME)

docker-shell: ## Shell into container
	docker exec -it $(APP_NAME) sh

# Production
up: docker-build docker-up ## Build and start containers

down: docker-down ## Stop containers

restart: docker-restart ## Restart containers

logs: docker-logs ## View logs

health: ## Check health
	@curl -s http://localhost:$(PORT)/api/health || echo "❌ Service not responding"

clean: ## Clean up containers and volumes
	docker compose down -v
	docker rmi $(APP_NAME):latest || true
	rm -rf data/*.db data/products/*.md

# Deployment
deploy: ## Deploy to VPS (requires SSH config)
	./scripts/deploy-vps.sh

update: ## Update on VPS
	./scripts/update.sh

# GitHub Actions
github-setup: ## Setup GitHub repository
	./scripts/github-setup.sh

ci-check: ## Check CI status
	@echo "Check GitHub Actions: https://github.com/$(shell git remote get-url origin | sed 's/.*\///' | sed 's/\.git//')/actions"

# Development
typecheck: ## Type check
	npm run typecheck || true

lint: ## Run linter
	npm run lint || true

test: ## Run tests
	npm test || true

# Database
db-reset: ## Reset database
	rm -rf data/*.db
	@echo "Database reset. Restart the server."

db-view: ## View database (requires sqlite3)
	@sqlite3 data/virtual-office.db ".tables"

# Product files
products-list: ## List product files
	@ls -la data/products/

products-clean: ## Clean old product files
	find data/products -name "*.md" -mtime +30 -delete
	@echo "Cleaned files older than 30 days"

.DEFAULT_GOAL := help
