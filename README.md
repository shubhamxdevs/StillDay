# Stillday

A private, installable album for 365 consecutive days. You own the two logins. There is one photo per day, shared between the two accounts.

## First run on Windows

1. Install Node.js 22.14 or newer. Extract the entire ZIP into a folder such as `C:\Projects\Stillday`. Keep it separate from Hush.
2. Double-click **Start-Stillday.cmd** in the extracted folder. Internet is needed for the initial npm install. Leave the terminal open. You can start without Neon or a .env file.
3. Set your owner email and a new Stillday password. Then set a different email and password for the read-only viewer. Use 12 to 128 characters per password. These are independent app logins. Do not reuse your mailbox passwords. There is no public registration or email verification.
4. Open [Stillday](http://localhost:5188). On later visits use the same launcher. Press Ctrl+C in the terminal to stop the app before managing accounts, moving the album or making a backup.
5. Day 1 is **1 January 2027**. Your empty album opens there. After you have a photo, reopening goes to the current day in India. If you miss a day, tap **Missed a day?**, tap a missing date, choose the image and confirm **Save photo**. You can also pick any date from 1 January through today and open it first. The missing list is empty on Day 1. No future dates are allowed.

The standalone HTML preview starts empty and clears on reload. Use this full project to keep your photos.

### Terminal alternative

In PowerShell or Windows Terminal inside the extracted project folder, run these commands in order.

```sh
npm ci
npm run setup
npm run dev
```

If Git Bash reports a terminal error, use the launcher or PowerShell. Local mode runs only on this computer. It uses embedded PostgreSQL (PGlite) in `%USERPROFILE%\.stillday\2027` on Windows or `~/.stillday/2027` on macOS and Linux. All copies of this project under the same OS user share this folder. It contains private photos and credentials. Protect your OS account and back up the whole folder with the server stopped. Keep original images separately.

## Move to Neon later

1. Stop Stillday. Create a separate empty database in your [Neon console](https://console.neon.tech) and copy its PostgreSQL connection URL. No changes to Hush are needed.
2. In the Stillday project run `npm run neon`. Paste the URL at the masked prompt and confirm the copy. Let the command finish. It copies both accounts, dates, photos and thumbnails. It refuses an existing Stillday schema. Your old local copy remains a backup. There is no ongoing sync between the two databases.
3. The command writes DATABASE_URL to a new private .env file after the copy. Do not create that file before the migration. Never commit it. Run `npm run dev`, sign in again and check the photos. The app will now use Neon. Sessions stay out of the transfer.
4. If you already used the earlier Stillday with Neon and want to keep that existing album, put the existing .env into this extracted folder before setup instead of running the migration. Its original dates and accounts are preserved. Remove an unintended DATABASE_URL from your shell before starting a local album.

## Deploy and install on a phone

Use one HTTPS Node service. Both accounts must open the same deployed address. The laptop's localhost address only works on that laptop.

1. Complete the Neon migration first. Push this folder to its own private GitHub repository. Check that .env is ignored and that no passwords are staged. Never put a database URL in frontend code or a VITE_ variable.
2. In [Render](https://dashboard.render.com), create a Blueprint from the repository and supply DATABASE_URL when prompted. Use the same Neon URL as in local setup. The included render.yaml builds the React app and serves the API from the same service. Check the selected plan before creating the service.
3. For manual deployment, choose a Node Web Service. Use `npm ci && npm run build` for build, `npm start` for start, and `/health` for the optional process health check. Set DATABASE_URL and Node 22.14+ or 24. Set TRUST_PROXY_HOPS=1 only behind one trusted reverse proxy. The hosting service sets PORT. Production cookies require HTTPS.
4. Visit the HTTPS URL on your phone. Sign in and tap the settings icon, then **Install app**. On Android, the Chrome menu also offers **Install app** or **Add to Home screen**. On iPhone, open in Safari and choose **Share → Add to Home Screen**, then enable **Open as Web App** if offered.
5. Try a photo and confirm it appears for the viewer. Keep your original photos backed up separately.

The installable app needs the network for private data. Its service worker saves an offline notice only. On a sleeping free service the first request can take a while. Retry on a temporary connection error.

## Access and account changes

| Permission | Owner | Viewer |
| --- | --- | --- |
| View, compare, play and save a copy | Yes | Yes |
| Capture, import, replace or delete | Yes | No |

There is no public signup or web-based password reset. Set credentials on your own computer with database access. Stop the local server and run `npm run accounts`, choose a role, enter the email and a fresh password, and confirm. This revokes that role's sessions. It leaves the other account and the photos alone. Keep the database URL private as it gives administrative access. The website cannot stop someone who can see a photo from copying it or taking a screenshot.

Each session lasts up to 30 days on a browser that keeps cookies. Use Settings → Sign out on shared devices. Account passwords are salted and hashed using scrypt. Photos are accessible to administrators of the database and server. The app does not provide end-to-end encryption.

## Recording and comparing

- Tap **Missed a day?** to jump to a date, or use the arrows. **Take photo** requests the front camera on supporting phones. The OS can show a chooser. **Upload** also works with pictures from your gallery. On devices that cannot decode a camera format such as HEIC, choose JPEG.
- Confirm the day before saving. For an existing day, confirm replacement. Replacing or deleting removes the previous image from the album. There is no undo.
- For batch import, select up to 365 files. They fill consecutive dates starting at the date you choose, in the order supplied by the device. A skipped slot still consumes its assigned day. Alternatively check the filename option for dates such as 2027-01-15.jpg or IMG_20270115.jpg. Check the assignments before saving. Invalid, duplicate, existing and future dates are skipped. Keep the app open. A stopped batch keeps completed uploads.
- In Album choose **Select two**, tap any pair, then **Compare**. Use the divider to reveal changes or switch to **Playback**. Playback shows all saved days in order and skips gaps. Pause to see the full version. Consistent distance, lighting and framing make comparisons easier.
- The device converts photos to JPEG, up to 2,048 pixels on the long side, before upload. The browser can read originals up to 60 MB if the device has enough memory. The API rejects individual uploads of 1,200,000 bytes or more. The saved JPEG must also be strictly under that limit. The server decodes, strips metadata and re-encodes the photo. Thumbnails stay below 50,000 bytes. The selected database stores both as binary data, together with account hashes, sessions and dates.
- A full album holds less than 438 MB of photo data and 18.25 MB of thumbnails, excluding database overhead, indexes and history. Check Neon usage periodically, particularly after replacing many images. No external media bucket is required.

## Checks

`npm run build` builds the production UI. `npm test` runs the date, local API, restart and migration checks using disposable databases. For API integration tests with PostgreSQL, point STILLDAY_TEST_DATABASE at an empty disposable local PostgreSQL database named stillday_test. The tests create tables and sample rows there. They reject remote hosts and never use your normal album URL for these tests.
