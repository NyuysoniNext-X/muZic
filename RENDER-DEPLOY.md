# Deploy to Render

## Quick Steps

1. **Push code to GitHub**
   ```bash
   git init
   git add .
   git commit -m "Initial commit"
   git remote add origin https://github.com/YOUR_USERNAME/muzic.git
   git push -u origin main
   ```

2. **Create Render account** at https://render.com

3. **New Web Service**
   - Connect GitHub repo
   - Build: `npm install && npm run build`
   - Start: `npm start`
   - Environment: Node 22

4. **Add Docker support** (render.yaml)
   ```yaml
   services:
     - type: web
       name: muzic
       env: node
       buildCommand: npm install && npm run build
       startCommand: npm start
       envVars:
         - key: NODE_ENV
         - key: PORT
           value: 3000
   ```

5. **Persistent Storage**
   In Render dashboard → Storage tab, add:
   - Path: `/app/data/audio`
   - Size: 5 GB (or as needed)

## Important Notes

- yt-dlp is installed via Dockerfile
- Music files stored in `/app/data/audio` (Docker) or `~/Music/Muzic` (local)
- For production, set `DOCKER=true` environment variable

## Troubleshooting

- If builds fail: Check Node version (needs 22+)
- If downloads timeout: Increase timeout in `src/lib/ytdlp.ts`
- For playlist imports: May need to increase function timeout
