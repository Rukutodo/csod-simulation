# Technical Documentation: `server.js` (Backend CSOD Integration)

## 1. Authentication & Token Management

### 1.1. Fetching the OAuth2 Token
**Code Snippet:**
```javascript
async function fetchCsodToken() {
  const tokenUrl = `https://${process.env.CSOD_TENANT_ID}.csod.com/services/api/oauth2/token`;
  const form = qs.stringify({
    grant_type: "client_credentials",
    client_id: process.env.CSOD_CLIENT_ID,
    client_secret: process.env.CSOD_CLIENT_SECRET,
    scope: process.env.CSOD_SCOPE || "all",
  });

  try {
    const response = await axios.post(tokenUrl, form, {
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      timeout: 15000,
    });
    tokenCache.access_token = response.data.access_token;
    tokenCache.expires_at = Date.now() + response.data.expires_in * 1000;
    return tokenCache.access_token;
  } catch (err) { ... }
}
```
**Used For**: Authenticating the server with Cornerstone OnDemand.
**How it's used**: It sends the `client_id` and `client_secret` (stored in `.env`) to CSOD's OAuth2 endpoint. It returns a Bearer token that is required for all subsequent API calls.

### 1.2. Token Caching
**Code Snippet:**
```javascript
async function getAccessToken() {
  const now = Date.now();
  if (tokenCache.access_token && now < tokenCache.expires_at) {
    return tokenCache.access_token;
  }
  return await fetchCsodToken();
}
```
**Used For**: Optimizing API performance.
**How it's used**: Before every API call, this function is invoked. It checks if the current token is still valid (not expired). If valid, it returns the cached token; otherwise, it triggers a fresh login.

---

## 2. Data Processing & Normalization

### 2.1. Recursive XML Item Discovery
**Code Snippet:**
```javascript
function findAllTranscriptItems(obj, acc = []) {
  if (!obj || typeof obj !== "object") return acc;
  for (const [key, val] of Object.entries(obj)) {
    if (key === "TranscriptItem") {
      if (Array.isArray(val)) acc.push(...val);
      else acc.push(val);
    }
    // ... recursive search in arrays and nested objects
  }
  return acc;
}
```
**Used For**: Navigating inconsistent CSOD XML structures.
**How it's used**: CSOD's legacy XML APIs often return the `TranscriptItem` tag at different nesting levels depending on the user. This function deep-scans the parsed XML object and extracts every training record into a flat array.

### 2.2. Status Filtering Logic
**Code Snippet:**
```javascript
function isActiveStatus(status) {
  const s = (status || "").toLowerCase();
  return !(
    s.includes("completed") || s.includes("archived") ||
    s.includes("removed") || s.includes("cancelled")
  );
}
```
**Used For**: Business logic filtering.
**How it's used**: The dashboard only shows "active" tasks. This function is used during the loop in `/gettasks` to skip any training that the user has already finished or that has been revoked.

---

## 3. Core API Endpoints

### 3.1. Curriculum Expansion (`/gettasks`)
**Code Snippet:**
```javascript
if (loType === "curriculum") {
    // 1. Get Curriculum DeepLink
    parentDetails = await fetchLoDetails(normalizedItem.LoId, "TruptiM");
    
    // 2. Get Child LOs (JSON V1 API)
    const childResp = await axios.get(`${BASE_URL}/services/api/v1/transcripts/curriculum-child-lo-data`, {
        params: { userId: numericUserID, learningObjectId: normalizedItem.LoId }
    });
    
    // 3. Map Child LOs to UI-ready objects
    for (const lo of childLos) {
        finalTranscripts.push({
            Title: lo.title,
            ParentCurriculum: { title: parentDetails.title, url: parentDetails.url }
            // ...
        });
    }
}
```
**Used For**: Providing a granular view of training plans.
**How it's used**: When the server detects a "Curriculum" type, it doesn't just return the parent. It performs "sub-queries" to find all individual courses inside that curriculum. This allows the frontend to show each specific course the user needs to take.

### 3.2. LO Detail Resolver (`fetchLoDetails`)
**Code Snippet:**
```javascript
async function fetchLoDetails(objectId, actorId = "TruptiM") {
  const cacheKey = `loDetails:${objectId}:${actorId}`;
  const cached = cacheGet(cacheKey); // Check TTL Cache
  if (cached) return cached;

  const resp = await axios.get(`${BASE_URL}/services/api/LO/GetDetails`, { ... });
  // ... parse XML
  const result = { title, url, objectId, actorId };
  cacheSet(cacheKey, result); // Save for 15 minutes
  return result;
}
```
**Used For**: Resolving Launch URLs and Titles.
**How it's used**: The main transcript API often lacks direct "Launch" links. This function calls a separate "GetDetails" API for each training. To prevent the server from slowing down, it caches the result for 15 minutes.

---

## 4. Server Execution

**Code Snippet:**
```javascript
const httpsOptions = {
  pfx: fs.readFileSync("localhost.pfx"),
  passphrase: "jnjadmin",
};
https.createServer(httpsOptions, app).listen(3001, "0.0.0.0", () => {
  console.log(`https server running on 3001`);
});
```
**Used For**: Initializing the secure server.
**How it's used**: It reads a PKCS#12 certificate (`.pfx`) to enable SSL/TLS. This is mandatory because CSOD widgets usually require HTTPS to communicate with external local servers.
