#!/bin/bash

echo "Pushing to Render..."

# Push to GitHub first (Render imports from GitHub)
git add -A
git commit -m "Deploy to Render" || echo "No changes to commit"
git push origin main

echo "Next steps:"
echo "1. Go to https://render.com"
echo "2. Sign in or create account"
echo "3. Click 'New' → 'Web Service'"
echo "4. Connect your GitHub repo (muzic)"
echo "5. Use the render.yaml configuration"
echo "6. Click 'Create Service'"
