# Colorwme 🎨

A coloring game for two phones. One small server (`server.js`) runs the lobbies and also serves the app, so you only need to put **one** thing online.

## Put it online (free, about 15 minutes, do this on a computer)

**1. Put the files on GitHub**

1. Unzip `colorwme.zip`.
2. Sign in at github.com, click **+** > **New repository**, name it `colorwme`, and click **Create repository**.
3. Click **uploading an existing file**.
4. Open the unzipped `colorwme` folder and drag in **everything inside it** (including the `src` folder). Click **Commit changes**.

**2. Run it on Render**

1. Sign in at render.com with your GitHub account.
2. Click **New** > **Web Service** and pick your `colorwme` repository.
3. Fill in:

   | Setting | Value |
   | --- | --- |
   | Language | Node |
   | Build Command | `npm install && npm run build` |
   | Start Command | `npm start` |
   | Instance Type | Free |

4. Click **Deploy** and wait until it says **Live**. Your address is at the top, like `https://colorwme-xxxx.onrender.com`.

**3. Play**

1. Open that address on your phone, type your name and tap **Create a lobby**.
2. Tap **Share Invite Link** and send it to your partner.
3. They open it, type their name and tap **Join lobby**.

### Good to know about the free plan

- After 15 quiet minutes the server goes to sleep. The next visit takes about a minute to wake it.
- Sleeping, restarting or updating the server ends open lobbies. Save pictures you want to keep.

## Updating it later

1. Unzip the new `colorwme.zip`.
2. In your GitHub repository, click **Add file** > **Upload files**.
3. Drag in everything inside the `colorwme` folder, including `src`, and click **Commit changes**. New files replace the old ones.
4. Render rebuilds by itself in a few minutes. Open lobbies end when it does.

## Try it at home first (optional)

You need Node.js 20.19 or newer from nodejs.org. In a terminal, inside the `colorwme` folder:

```
npm install
npm run build
npm start
```

It prints two addresses. Open the **On the same Wi-Fi** one on both phones. The phones must be on the same Wi-Fi as the computer. If they can't connect, allow Node.js in the computer's firewall.

At home the address is not secure (http), so phones block the share menu. Read the code out loud instead of sharing the link, and press and hold a finished picture to save it. Both work normally once the app is online.

To test alone, tap **Play with Buddy** on the first screen. **Color solo** is just you: no lobby, and your pages stay on your phone.

## Using Vercel too (optional, not needed)

Vercel can host the app's pages while Render runs the server:

1. On Render, add the environment variable `CLIENT_URL` with your Vercel address.
2. On Vercel, import the same repository (it detects Vite) and add `VITE_SERVER_URL` with your Render address. Then redeploy.

Don't run `server.js` itself on Vercel. Lobbies live in the server's memory, and Vercel can end connections and use several copies of a server.

## Files

- `server.js`: lobbies, chat and syncing
- `src/Colorwme.jsx`: the app and most of the sheets
- `src/usSheets.js`: nine sheets (eight "Us" and Potty Party), traced from your own drawings
- `src/moreSheets.js`: seven more sheets traced from your drawings (Winter, Space, Nature, Cozy)
- `src/poopySheets.js`: four "My Poopy" sheets, which also show up in "Us"
- `src/main.jsx`, `src/index.css`, `index.html`, `vite.config.js`, `package.json`: setup you can leave alone

## The app icon and Our Gallery

- `public/` holds the app icon and the small file that lets phones install Colorwme on the home screen. Upload this folder too.
- `src/cover.js` holds the colors of the picture on the opening screen.
- Our Gallery lives in each phone's own browser, not on the server. Clearing that browser's data empties it.
