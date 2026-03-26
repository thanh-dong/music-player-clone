# YouTube Data API Setup Guide

## 1. Create a Google Cloud Project

1. Go to https://console.cloud.google.com/
2. Click the project dropdown at the top → **"New Project"**
3. Enter a project name (e.g. `music-player`) and click **"Create"**
4. Wait for the project to be created, then select it

---

## 2. Enable the YouTube Data API v3

1. In the left sidebar, go to **"APIs & Services"** → **"Library"**
2. Search for **"YouTube Data API v3"**
3. Click the result and then click **"Enable"**

---

## 3. Create an API Key

1. Go to **"APIs & Services"** → **"Credentials"**
2. Click **"+ Create Credentials"** → **"API key"**
3. Copy the generated key — you will need it for the `.env` file
4. Click **"Edit API key"** to restrict it (recommended)

---

## 4. Restrict the API Key (Recommended)

Restricting the key limits damage if it is ever leaked.

### Application restrictions

| Environment | Setting |
|---|---|
| Local development | None (or IP addresses) |
| Production server | **IP addresses** — add your server's public IP |

### API restrictions

1. Select **"Restrict key"**
2. Choose **"YouTube Data API v3"** from the dropdown
3. Click **"Save"**

---

## 5. Set the Environment Variable

Add the key to your `.env` file at the monorepo root:

```env
# --- YouTube Data API ---
YOUTUBE_API_KEY=AIza...   # YouTube Data API v3 key
```

The variable is optional. When omitted, the app falls back to the YouTube oEmbed endpoint, which provides title and thumbnail but **no embeddability check, duration, or genre**.

---

## 6. Multiple API Keys (Optional)

If you expect high usage or want to avoid downtime when a key's daily quota is exhausted, you can configure multiple API keys. The server automatically rotates to the next available key when one hits its quota limit.

### Setup

Create multiple API keys following steps 3–4 above, then set them as a comma-separated list:

```env
YOUTUBE_API_KEYS=AIza...key1,AIza...key2,AIza...key3
```

When `YOUTUBE_API_KEYS` is set, it takes priority over `YOUTUBE_API_KEY` (singular). If only `YOUTUBE_API_KEY` is set, it works as before with a single key.

### How rotation works

1. The server uses the first key in the list
2. If a YouTube API call returns `quotaExceeded`, the server marks that key as exhausted and retries with the next key
3. This continues until a request succeeds or all keys are exhausted
4. Exhausted keys reset on server restart

### Capacity planning

Each key gets 10,000 units/day. With 3 keys, you get ~30,000 units/day (~10,000 video lookups).

---

## 7. What the Key Unlocks

| Feature | Without key (oEmbed) | With key (Data API v3) |
|---|---|---|
| Title | Yes | Yes |
| Thumbnail | Yes | Yes |
| Embeddable check | No | Yes |
| Duration | No | Yes |
| Category / Genre | No | Yes |
| Tags | No | Yes |

---

## 8. Quota and Limits

The YouTube Data API v3 uses a unit-based quota system.

| Default daily quota | 10,000 units |
|---|---|
| `videos.list` (snippet + contentDetails + status) | **3 units per call** |
| Effective daily limit at 3 units/call | ~3,333 video lookups/day |

If you expect higher volume, request a quota increase via the Google Cloud Console under **"APIs & Services"** → **"Quotas & System Limits"**.

---

## 9. Verify the Setup

Start the server and add a YouTube song via the UI. Check the server logs — you should see metadata fetched with `embeddable`, `duration_seconds`, and `category` populated. If the key is missing or invalid the server falls back to oEmbed silently.

You can also test the API directly with curl:

```bash
curl "https://www.googleapis.com/youtube/v3/videos?id=dQw4w9WgXcQ&part=snippet,contentDetails,status&key=YOUR_API_KEY"
```

A successful response contains an `items` array with `snippet`, `contentDetails`, and `status` fields.

---

## Troubleshooting

| Issue | Fix |
|---|---|
| `403 accessNotConfigured` | YouTube Data API v3 is not enabled for the project |
| `403 keyInvalid` | The API key is wrong or has been deleted |
| `403 ipRefererBlocked` | Application restriction is blocking the request — update the allowed IPs |
| `400 badRequest` | The video ID passed is malformed |
| Quota exceeded (`403 quotaExceeded`) | Daily 10,000-unit limit hit — wait until midnight Pacific Time or request an increase |
| `embeddable: null` in response | Key is missing — server used oEmbed fallback |
| All keys exhausted | All configured keys hit their daily quota — add more keys to `YOUTUBE_API_KEYS` or wait until midnight Pacific Time |
