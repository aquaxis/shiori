.PHONY: all build test clean install

DIST_DIR = dist
SRC_DIR = src
TEMPLATES_SRC = $(SRC_DIR)/templates
WASM_SRC = $(SRC_DIR)/parser/wasm

all: build

build:
	npx tsc
	cp -r $(TEMPLATES_SRC) $(DIST_DIR)/
	cp -r $(WASM_SRC) $(DIST_DIR)/parser/

test:
	npx vitest run

clean:
	rm -rf $(DIST_DIR)

install:
	npm install
