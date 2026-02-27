#!/usr/bin/env bash
set -euo pipefail

# Remote deployment script intended to run on the EC2 instance.
# GitHub Actions will SSH in, set APP_DIR, and invoke this script.

APP_DIR="${APP_DIR:-/home/ubuntu/fitnessApp}"
PYTHON_BIN="${PYTHON_BIN:-python3}"

echo "Using APP_DIR=${APP_DIR}"
cd "${APP_DIR}"

echo "Pulling latest code..."
git fetch --all
git reset --hard origin/main

echo "Creating / activating virtualenv..."
if [ ! -d "venv" ]; then
  "${PYTHON_BIN}" -m venv venv
fi
source venv/bin/activate

echo "Installing dependencies..."
pip install --upgrade pip
pip install -r requirements.txt

echo "Restarting application..."
pkill -f "uvicorn app.main:app" || true
nohup python backend/main.py > app.log 2>&1 &

echo "Deployment complete. App should be reachable on port 8000."

