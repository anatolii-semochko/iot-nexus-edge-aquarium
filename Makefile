.PHONY: up down up-all down-all build logs ps restart edgex-up edgex-down sh check-version check-ports attach-can-bus

COMPOSE       := docker compose -f docker-compose.yml
COMPOSE_FULL  := docker compose -f docker-compose.yml -f docker-compose.edgex.yml

# Version check (Фаза В extension points design, nexus-edge AGENTS_TO_DO.md
# 2026-07-29) - simple exact-version comparison, warns and continues
# rather than blocking. Deliberately not a semver-range compatibility
# check - premature without more than one real target project to learn
# the actual shape of a compatibility break from.
#
# Targeted grep/cut per var rather than `. ./.env` - .env is dotenv
# format (unquoted values, spaces allowed - e.g. PROJECT_NAME="Test
# House"), which is not valid POSIX shell assignment syntax when
# sourced directly (found 2026-07-31: `make up-all` hard-failed, not
# just warned, for any project with a multi-word display name).
check-version:
	@if [ -f .env ]; then \
	  NEXUS_EDGE_SOURCE_PATH=$$(grep -m1 '^NEXUS_EDGE_SOURCE_PATH=' .env | cut -d= -f2-); \
	  NEXUS_EDGE_VERSION=$$(grep -m1 '^NEXUS_EDGE_VERSION=' .env | cut -d= -f2-); \
	  if [ -n "$$NEXUS_EDGE_SOURCE_PATH" ] && [ -f "$$NEXUS_EDGE_SOURCE_PATH/package.json" ]; then \
	    CURRENT=$$(grep -m1 '"version"' "$$NEXUS_EDGE_SOURCE_PATH/package.json" | sed -E 's/.*"version": *"([^"]+)".*/\1/'); \
	    if [ -n "$$CURRENT" ] && [ "$$CURRENT" != "$$NEXUS_EDGE_VERSION" ]; then \
	      echo "WARNING: nexus-edge at $$NEXUS_EDGE_SOURCE_PATH is version $$CURRENT, this project was generated/last updated against $$NEXUS_EDGE_VERSION - review nexus-edge's changes before building."; \
	    fi; \
	  fi; \
	fi

# Host-port collision check (Пропозиція Е, AGENTS_TO_DO.md 2026-07-29,
# implemented 2026-07-31) - same warn-not-block pattern as check-version:
# tells you about a real problem, doesn't stop the build over it.
check-ports:
	@./scripts/check-ports.sh --check

## Platform services only (postgres, redis, rabbitmq, orchestrator, api, ui)
up: check-version check-ports
	$(COMPOSE) up -d --build

down:
	$(COMPOSE) down

## Platform + EdgeX Foundry stack
up-all: check-version check-ports
	$(COMPOSE_FULL) up -d --build

down-all:
	$(COMPOSE_FULL) down

## EdgeX Foundry stack only
edgex-up:
	docker compose -f docker-compose.edgex.yml up -d

edgex-down:
	docker compose -f docker-compose.edgex.yml down

build: check-version check-ports
	$(COMPOSE_FULL) build

rebuild: build up-all attach-can-bus

logs:
	$(COMPOSE_FULL) logs -f

ps:
	$(COMPOSE_FULL) ps

## Usage: make sh SERVICE=orchestrator
sh:
	$(COMPOSE_FULL) exec $(SERVICE) sh

restart:
	$(COMPOSE_FULL) restart

## Move the host's real CAN interface into device-service's own network
## namespace (see scripts/attach-can-bus.sh) - opt-in, not a dependency
## of up-all/edgex-up since CAN hardware isn't present on every dev
## machine. Needs sudo - run interactively, not from a non-interactive
## shell. Usage: make attach-can-bus [IFACE=can0] [BITRATE=500000]
attach-can-bus:
	@./scripts/attach-can-bus.sh $(IFACE) $(BITRATE)
