// -------------------------------
// server.js (WORKING CSOD VERSION)
// -------------------------------

require("dotenv").config();
const express = require("express");
const axios = require("axios");
const qs = require("querystring");
const https = require("https");
const fs = require("fs");
const xml2js = require("xml2js");
const { processors } = require("xml2js");

const app = express();

const path = require("path");

const cors = require("cors");
const { isNumberObject } = require("util/types");

app.use(
  cors({
    origin: "https://jnj3-data-pilot.csod.com",
    methods: ["GET", "POST", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);

app.use(express.json());
app.use(express.static("public"));

// ----------------------------------
// Validate environment variables
// ----------------------------------
["CSOD_CLIENT_ID", "CSOD_CLIENT_SECRET", "CSOD_TENANT_ID"].forEach((key) => {
  if (!process.env[key]) console.warn(`? Missing .env variable: ${key}`);
});
const ACTOR_ID = "TruptiM";
// ----------------------------------
// Token Cache (in memory)
// ----------------------------------
let tokenCache = {
  access_token: null,
  expires_at: 0,
};

function createXmlParser() {
  return new xml2js.Parser({
    explicitArray: true, // predictable normalization
    ignoreAttrs: false,
    tagNameProcessors: [processors.stripPrefix], // strip 'a:' namespaces
    attrNameProcessors: [processors.stripPrefix],
  });
}

function getText(node) {
  if (node == null) return "";
  if (Array.isArray(node)) return getText(node[0]);
  if (typeof node === "string") return node;
  if (typeof node === "object") {
    if ("_" in node && typeof node._ === "string") return node._;
    const keys = Object.keys(node);
    if (keys.length > 0) return getText(node[keys[0]]);
    return "";
  }
  return String(node);
}

// ===== Find ALL TranscriptItems recursively =====
function findAllTranscriptItems(obj, acc = []) {
  if (!obj || typeof obj !== "object") return acc;

  for (const [key, val] of Object.entries(obj)) {
    if (key === "TranscriptItem") {
      if (Array.isArray(val)) acc.push(...val);
      else acc.push(val);
    }
    if (Array.isArray(val)) {
      val.forEach((v) => findAllTranscriptItems(v, acc));
    } else if (val && typeof val === "object") {
      findAllTranscriptItems(val, acc);
    }
  }
  return acc;
}

// ===== Status helper =====
function isActiveStatus(status) {
  const s = (status || "").toLowerCase();
  return !(
    s.includes("completed") ||
    s.includes("complete") ||
    s.includes("archived") ||
    s.includes("removed") ||
    s.includes("cancelled") ||
    s.includes("canceled") ||
    s.includes("pending prior training")
  );
}

// ----------------------------------
// FETCH TOKEN (MUST BE URLENCODED)
// ----------------------------------
async function fetchCsodToken() {
  const tokenUrl = `https://${process.env.CSOD_TENANT_ID}.csod.com/services/api/oauth2/token`;

  const form = qs.stringify({
    grant_type: "client_credentials",
    client_id: process.env.CSOD_CLIENT_ID,
    client_secret: process.env.CSOD_CLIENT_SECRET,
    scope: process.env.CSOD_SCOPE || "all",
  });

  console.log(form.toString());

  try {
    const response = await axios.post(tokenUrl, form, {
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      // validateStatus: () => true,
      timeout: 15000,
    });

    if (response.status !== 200 || !response.data?.access_token) {
      console.error("? Token endpoint returned non-200 or no access_token");
      console.error("Status:", response.status);
      console.error(
        "Body:",
        typeof response.data === "string"
          ? response.data
          : JSON.stringify(response.data, null, 2),
      );
      return null;
    }
    tokenCache.access_token = response.data.access_token;
    tokenCache.expires_at = Date.now() + response.data.expires_in * 1000;

    console.log("NEW TOKEN GENERATED:-", tokenCache.access_token);
    return tokenCache.access_token;
  } catch (err) {
    console.error("TOKEN GENERATION FAILED");
    console.error(err.response?.data || err);
    return null;
  }
}

// ----------------------------------
// GET valid token (cached)
// ----------------------------------
async function getAccessToken() {
  const now = Date.now();
  if (tokenCache.access_token && now < tokenCache.expires_at) {
    return tokenCache.access_token;
  }
  return await fetchCsodToken();
}

// ===== NEW: Simple in-memory TTL cache =====
const _cache = new Map();
/** set cache with TTL (ms) */
function cacheSet(key, value, ttlMs = 15 * 60 * 1000) {
  _cache.set(key, { value, exp: Date.now() + ttlMs });
}
/** get cache value if not expired */
function cacheGet(key) {
  const item = _cache.get(key);
  if (!item) return undefined;
  if (item.exp < Date.now()) {
    _cache.delete(key);
    return undefined;
  }
  return item.value;
}

// ===== Fetch LO Details (Title + DeepLinkURL) =====
// async function fetchLoDetails(objectId, actorId = 'TruptiM') {
//   const cacheKey = `loDetails:${objectId}:${actorId}`;
//   const cached = cacheGet(cacheKey);
//   if (cached) return cached;

//   const parser = createXmlParser();
//   const resp = await xmlClient.get('/services/api/LO/GetDetails', {
//     params: { ObjectID: objectId, ActorID: actorId }
//   });

//   const parsed = await parser.parseStringPromise(resp.data);

//   const statusNode = getFirstByTag(parsed, 'status');
//   const status = getText(statusNode) || '200';

//   // Prefer the trainingItem section
//   const trainingItem = getFirstByTag(parsed, 'trainingItem') || {};
//   const titleFromTrainingItem = getText(trainingItem.Title);
//   const deepLinkFromTrainingItem = getText(trainingItem.DeepLinkURL);

//   // Fallback: search anywhere
//   const titleAny = getText(getFirstByTag(parsed, 'Title'));
//   const urlAny = getText(getFirstByTag(parsed, 'DeepLinkURL'));

//   const title = titleFromTrainingItem || titleAny || '';
//   let url = deepLinkFromTrainingItem || urlAny || '';

//   if (status !== '200' || !title) {
//     const err = new Error('LO details not found or invalid response');
//     err.status = 404;
//     throw err;
//   }

//   // ✅ Only fallback if DeepLinkURL missing
//   if (!url) {
//     url = `${BASE_URL}/LMS/LO/Details.aspx?loid=${encodeURIComponent(objectId)}`;
//   }

//   const result = { title, url, objectId, actorId };
//   cacheSet(cacheKey, result);
//   return result;
// }

async function fetchLoDetails(objectId, actorId = "TruptiM") {
  const cacheKey = `loDetails:${objectId}:${actorId}`;
  const cached = cacheGet(cacheKey);
  if (cached) return cached;

  const token = await getAccessToken(); // ✅ fresh token
  const parser = createXmlParser();

  const resp = await axios.get(`${BASE_URL}/services/api/LO/GetDetails`, {
    headers: {
      Authorization: `Bearer ${token}`,
      "x-csod-tenantid": process.env.CSOD_TENANT_ID, // ✅ consistent key
      Accept: "application/xml",
    },
    params: { ObjectID: objectId, ActorID: actorId },
    responseType: "text",
    timeout: 10000,
  });
  const parsed = await parser.parseStringPromise(resp.data);
  const statusNode = getFirstByTag(parsed, "status");
  const status = getText(statusNode) || "200";

  const trainingItem = getFirstByTag(parsed, "trainingItem") || {};
  const titleFromTrainingItem = getText(trainingItem.Title);
  const deepLinkFromTrainingItem = getText(trainingItem.DeepLinkURL);

  const titleAny = getText(getFirstByTag(parsed, "Title"));
  const urlAny = getText(getFirstByTag(parsed, "DeepLinkURL"));

  const title = titleFromTrainingItem || titleAny || "";
  let url = deepLinkFromTrainingItem || urlAny || "";

  if (status !== "200" || !title) {
    const err = new Error("LO details not found or invalid response");
    err.status = 404;
    throw err;
  }
  if (!url) {
    url = `${BASE_URL}/LMS/LO/Details.aspx?loid=${encodeURIComponent(objectId)}`;
  }

  const result = { title, url, objectId, actorId };
  cacheSet(cacheKey, result);
  return result;
}

// app.get('/getTranscript', async (req, res) => {
//   const { userID } = req.query;
//   if (!userID) {
//     return res.status(400).json({ error: 'userID is required' });
//   }

//   const token = await getAccessToken();
//   if(!token) return res.status(400).json({error:"unable to generate token"});

//   console.log(typeof userID);
//   console.log("Server call:",userID);
//   numericuserID = Number(userID);
//   const url = 'https://jnj3-data-pilot.csod.com/services/api/v1/transcripts/overview?userId='+ parseInt(userID, 10);
//   try {

//     console.log('url', url);
//     const response = await axios.get(url, {
//       headers: {
//         Authorization: `Bearer ${token}`, // Make sure token is defined
//         "x-csod-tenantid": 'jnj3-data-pilot',
//         Accept: "application/xml",
//       },
//     });

//     res.status(response.status).json(response.data);
//   } catch (error) {
//     const status = error.response?.status || 500;
//     const errData = error.response?.data || { message: error.message };
//     console.error('❌ CSOD error:', status, errData);
//     res.status(status).json(errData);
//   }
// });

app.get("/getTranscript", async (req, res) => {
  const { userID } = req.query;
  if (!userID) return res.status(400).json({ error: "userID is required" });

  const token = await getAccessToken();
  if (!token)
    return res.status(400).json({ error: "unable to generate token" });

  const url = `${BASE_URL}/services/api/v1/transcripts/overview?userId=${parseInt(userID, 10)}`;

  try {
    const response = await axios.get(url, {
      headers: {
        Authorization: `Bearer ${token}`,
        "x-csod-tenantid": process.env.CSOD_TENANT_ID, // ✅ unified key
        Accept: "application/xml",
      },
      timeout: 15000,
    });
    res.status(response.status).json(response.data);
  } catch (error) {
    const status = error.response?.status || 500;
    const errData = error.response?.data || { message: error.message };
    console.error("❌ CSOD error:", status, errData);
    res.status(status).json(errData);
  }
});

// app.get('/gettasks',async (req,res)=>{
//   const {externalID,userID} = req.query;
//   if (!externalID && isNumberObject(externalId)) {
//     return res.status(400).json({ error: 'external is required' });
//   }
//   const token = await getAccessToken();
//   if(!token) return res.status(400).json({error:"unable to generate token"});

//   console.log(typeof externalID);
//   console.log("Server call:",externalID);
//   const url = 'https://jnj3-data-pilot.csod.com/services/api/TranscriptAndTask/Transcript?userId='+ encodeURIComponent(externalID);

//   try {
//     console.log('url', url);
//     const response = await axios.get(url, {
//       headers: {
//         Authorization: `Bearer ${token}`, // Make sure token is defined
//         "x-csod-tenantid": 'jnj3-data-pilot',
//         Accept: "application/xml",
//       },
//     });
//     const parser = createXmlParser();
//     const parsedXml = await parser.parseStringPromise(response.data);

//     const transcriptsRaw = findAllTranscriptItems(parsedXml);
//     const transcripts = Array.isArray(transcriptsRaw) ? transcriptsRaw : [];

//     console.log('🔎 Raw parsed sample (first item):', transcripts[0]);
//     console.log('✅ Transcript items found:', transcripts.length);

//     // 2) Normalize and expand curricula
//     const finalTranscripts = [];

//     for (const item of transcripts) {
//       const normalizedItem = {
//         Title: getText(item.Title),
//         Status: getText(item.Status),
//         DueDate: getText(item.DueDate),
//         LoType: getText(item.LoType),
//         LoId: getText(item.LoId),
//         LaunchUrl: getText(item.LaunchUrl) // may be empty for some LO types
//       };

//       if (!isActiveStatus(normalizedItem.Status)) continue;

//       const loType = (normalizedItem.LoType || '').toLowerCase();

//       // Non-curriculum items
//       if (loType !== 'curriculum') {
//         finalTranscripts.push(normalizedItem);
//         continue;
//       }

//       // ===== NEW: fetch parent curriculum details once (Title + DeepLink) =====
//       let parentDetails = null;
//       try {
//         parentDetails = await fetchLoDetails(normalizedItem.LoId, "TruptiM");
//       } catch (e) {
//         console.warn('⚠️ Failed to fetch parent curriculum LO details:', normalizedItem.LoId, e.message);
//       }

//       // Curriculum → fetch child LOs (JSON v1) — lowercase 'userId' + numeric id
//       const childResp = await axios.get(
//         `https://jnj3-data-pilot.csod.com/services/api/v1/transcripts/curriculum-child-lo-data`,
//         {
//           headers: {
//             Authorization: `Bearer ${token}`,
//             'x-csod-tenant-id': process.env.CSOD_TENANT_ID,
//             Accept: 'application/json'
//           },
//           params: {
//             userId: userID,                  // REQUIRED numeric for v1
//             learningObjectId: normalizedItem.LoId
//           }
//         }
//       );

//       const childLos = childResp.data?.data || [];
//       childLos.forEach(lo => {
//         if (!isActiveStatus(lo.status)) return;

//         finalTranscripts.push({
//           Title: lo.title || '',
//           Status: lo.status || '',
//           DueDate: lo.dueDate || normalizedItem.DueDate || '',
//           LoType: lo.loType || '',
//           LoId: lo.loId || '',
//           LaunchUrl: `https://jnj3-data-pilot.csod.com/LMS/LO/Details.aspx?loid=${encodeURIComponent(lo.loId || '')}`,
//           ParentCurriculumTitle: normalizedItem.Title || '',
//           // ===== NEW: give front-end direct clickable "Part of" info =====
//           ParentCurriculum: parentDetails
//             ? { title: parentDetails.title, url: parentDetails.url, loid: normalizedItem.LoId }
//             : { title: normalizedItem.Title || '', url: `https://jnj3-data-pilot.csod.com/LMS/LO/Details.aspx?loid=${encodeURIComponent(normalizedItem.LoId)}`, loid: normalizedItem.LoId }

//         });
//       });
//     }

//     // 3) Respond in the expected shape
//     res.json({
//       data: [
//         {
//           Transcripts: finalTranscripts
//         }
//       ]
//     });

//   }

//   catch (error) {
//     const status = error.status || error.response?.status || 500;
//     const data = error.response?.data || error.message || 'Unknown error';

//     // Try to surface XML error details (cornerstoneApi/fields)
//     if (typeof data === 'string' && data.includes('<cornerstoneApi')) {
//       console.error('❌ CSOD XML error:', data);
//     } else {
//       console.error('❌ Error in /getTranscript:', status, error.message);
//     }

//     res.status(status).json({ error: data });
//   }

// });

// ===== NEW: ROUTE — “Part of” (Title + DeepLink for a given LO) =====

app.get("/gettasks", async (req, res) => {
  const { externalID, userID } = req.query;
  console.log(externalID);
  if (!externalID)
    return res.status(400).json({ error: "externalID is required" });
  const numericUserID = Number(userID);
  if (!Number.isFinite(numericUserID))
    return res.status(400).json({ error: "userID must be numeric" });

  const token = await getAccessToken();
  if (!token)
    return res.status(400).json({ error: "unable to generate token" });

  try {
    const transcriptUrl = `${BASE_URL}/services/api/TranscriptAndTask/Transcript?userId=${encodeURIComponent(externalID)}`;
    const transcriptResp = await axios.get(transcriptUrl, {
      headers: {
        Authorization: `Bearer ${token}`,
        "x-csod-tenantid": process.env.CSOD_TENANT_ID, // ✅ unified key
        Accept: "application/xml",
      },
      responseType: "text",
    });

    const parser = createXmlParser();
    const parsedXml = await parser.parseStringPromise(transcriptResp.data);
    const transcriptsRaw = findAllTranscriptItems(parsedXml);
    const transcripts = Array.isArray(transcriptsRaw) ? transcriptsRaw : [];

    const finalTranscripts = [];
    for (const item of transcripts) {
      const normalizedItem = {
        Title: getText(item.Title),
        Status: getText(item.Status),
        DueDate: getText(item.DueDate),
        LoType: getText(item.LoType),
        LoId: getText(item.LoId),
        LaunchUrl: getText(item.LaunchUrl),
      };
      if (!isActiveStatus(normalizedItem.Status)) continue;

      const loType = (normalizedItem.LoType || "").toLowerCase();
      if (loType !== "curriculum") {
        let loDetails = null;

        try {
          // loDetails = await fetchLoDetails(normalizedItem.LoId, numericUserID);
          // loDetails = await fetchLoDetails(normalizedItem.LoId, ACTOR_ID);
          console.log(normalizedItem);
          loDetails = await fetchLoDetails(normalizedItem.LoId, ACTOR_ID);
          console.log("✅ LO DETAILS Received(DEBUG):", {
            title: loDetails.title,
            url: loDetails.url,
            objectId: loDetails.objectId,
            actorId: loDetails.actorId,
          });
        } catch (e) {
          console.warn(
            "LO/GetDetails failed:",
            normalizedItem.LoId,
            ACTOR_ID,
            e.response.data,
          );
        }

        finalTranscripts.push({
          ...normalizedItem,
          LaunchUrl: loDetails?.url || normalizedItem.LaunchUrl || "",
        });

        continue;
      }

      // Parent curriculum details (XML)
      let parentDetails = null;
      try {
        parentDetails = await fetchLoDetails(normalizedItem.LoId, "TruptiM");
      } catch (e) {
        console.warn(
          "⚠️ Failed to fetch parent curriculum LO details:",
          normalizedItem.LoId,
          e,
        );
      }

      // Child LOs (JSON v1)
      const childResp = await axios.get(
        `${BASE_URL}/services/api/v1/transcripts/curriculum-child-lo-data`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "x-csod-tenantid": process.env.CSOD_TENANT_ID, // ✅ unified key
            Accept: "application/json",
          },
          params: {
            userId: numericUserID, // ✅ numeric for v1
            learningObjectId: normalizedItem.LoId,
          },
        },
      );

      const childLos = childResp.data?.data || [];

      for (const lo of childLos) {
        if (!isActiveStatus(lo.status)) continue;

        let childDetails = null;
        try {
          childDetails = await fetchLoDetails(lo.loId, ACTOR_ID);
        } catch (e) {
          console.warn(
            "Child LO/GetDetails failed:",
            lo.loId,
            ACTOR_ID,
            e.response.data,
          );
        }

        finalTranscripts.push({
          Title: lo.title || "",
          Status: lo.status || "",
          DueDate: lo.dueDate || normalizedItem.DueDate || "",
          LoType: lo.loType || "",
          LoId: lo.loId || "",
          LaunchUrl: childDetails
            ? childDetails.url
            : `${BASE_URL}/LMS/LO/Details.aspx?loid=${encodeURIComponent(lo.loId || "")}`,
          ParentCurriculumTitle: normalizedItem.Title || "",
          ParentCurriculum: parentDetails
            ? {
                title: parentDetails.title,
                url: parentDetails.url,
                loid: normalizedItem.LoId,
              }
            : {
                title: normalizedItem.Title || "",
                url: `${BASE_URL}/LMS/LO/Details.aspx?loid=${encodeURIComponent(normalizedItem.LoId)}`,
                loid: normalizedItem.LoId,
              },
        });
      }
    }

    res.json({ data: [{ Transcripts: finalTranscripts }] });
  } catch (error) {
    const status = error.status || error.response?.status || 500;
    const data = error.response?.data || error.message || "Unknown error";
    if (typeof data === "string" && data.includes("<cornerstoneApi")) {
      console.error("❌ CSOD XML error:", data);
    } else {
      console.error("❌ Error in /gettasks:", status, error.message);
    }
    res.status(status).json({ error: data });
  }
});

app.get("/partof", async (req, res) => {
  try {
    const objectId = (req.query.objectId || req.query.loid || "").trim();
    const actorId = (
      req.query.actorId ||
      req.query.username ||
      "TruptiM"
    ).trim();

    if (!objectId) {
      return res
        .status(400)
        .json({ error: "objectId (or loid) query param is required" });
    }

    const details = await fetchLoDetails(objectId, actorId);

    res.json({
      title: details.title,
      url: details.url,
      objectId: details.objectId,
      actorId: details.actorId,
      source: "CSOD LO/GetDetails (cached)",
    });
  } catch (error) {
    const status = error.status || error.response?.status || 500;
    const data = error.response?.data || error.message || "Unknown error";

    if (typeof data === "string" && data.includes("<cornerstoneApi")) {
      console.error("❌ CSOD LO/GetDetails XML error:", data);
    } else {
      console.error("❌ Error in /partof:", status, error.message);
    }

    res.status(status).json({ error: data });
  }
});

// ----------------------------------
// Health Check
// ----------------------------------
app.get("/health", (_req, res) => res.send("Server Up and Running"));

// Define BASE_URL once
const BASE_URL = "https://jnj3-data-pilot.csod.com";

// Find first tag in an xml2js object graph
function getFirstByTag(obj, tag) {
  if (!obj || typeof obj !== "object") return null;
  if (obj[tag]) return Array.isArray(obj[tag]) ? obj[tag][0] : obj[tag];
  for (const val of Object.values(obj)) {
    if (Array.isArray(val)) {
      for (const v of val) {
        const found = getFirstByTag(v, tag);
        if (found) return found;
      }
    } else if (val && typeof val === "object") {
      const found = getFirstByTag(val, tag);
      if (found) return found;
    }
  }
  return null;
}

// ----------------------------------
// Start server
// ----------------------------------

app.get("/", (req, res) => {
  res.send("HTTPS is working");
});

const httpsOptions = {
  pfx: fs.readFileSync("localhost.pfx"),
  passphrase: "jnjadmin",
};
const PORT = 3001;
https.createServer(httpsOptions, app).listen(PORT, "0.0.0.0", () => {
  console.log(`https server running on ${PORT}`);
});
// const hostname = "0.0.0.0";
// app.listen(3001, hostname, () => {
//   console.log("? Server running on http://awsbkynvaw0001:3001");
// });