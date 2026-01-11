# Deep-Dive Technical Documentation: `awsTest.html` (Frontend)

## 1. Architectural Overview
`awsTest.html` is a standalone "Widgetized Dashboard." It manages its own state, styles, and data fetching without external framework dependencies (Vanilla JS). It is designed to be hosted in an `<iframe>` or a portlet and communicates with its parent via the `postMessage` API.

---

## 2. Global State & Persistence
The application uses a hybrid storage strategy to ensure UI responsiveness and cross-tab synchronization.

**Code Snippet (Data Management):**
```javascript
const PROFILE_KEY = "CSOD_USER_PROFILE";
const METRICS_KEY = "CSOD_METRICS_DATA";

// Sync logic
window.addEventListener("storage", (e) => {
    if (e.key === PROFILE_KEY) updateQuickLinks();
});
```
*   **Purpose**: `localStorage` is used for the user profile and metrics to allow other internal pages (like `homePage.html`) to access the same data without re-fetching.
*   **Storage Event**: The `storage` listener ensures that if one widget updates the user profile, all other widgets on the same domain update their UI immediately.

---

## 3. The Data Engine (`loadTranscriptData`)

This is the most complex part of the application (Lines 1380–2400). It handles the transition from raw API data to a structured UI.

### 3.1. Multi-Step API Chain
**Code Snippet:**
```javascript
// Step 1: Get User Context & External ID
const v1Response = await fetch(`/getTranscript?userID=${userID}`);
const v1Data = await v1Response.json();
const externalID = v1Data.data.results[0].externalId;

// Step 2: Get Task List using the resolved External ID
const taskUrl = `/gettasks?externalID=${encodeURIComponent(externalID)}&userID=${userID}`;
const response = await fetch(taskUrl);
```
*   **Logic**: The app performs "Identity Resolution." It first hits a V1 API to get a legacy `externalId` (GUID), which is then required to call the primary `gettasks` endpoint.

### 3.2. Heuristic Training Type Mapping
**Code Snippet:**
```javascript
function mapTrainingTypeToIcon(trainingTypeRaw) {
    const s = normalize(trainingTypeRaw || "");
    if (s.includes("curriculum")) return { typeDisplay: "Curriculum", iconHtml: svgBooks() };
    if (s.includes("online") || s.includes("class")) return { typeDisplay: "Online Class", iconHtml: svgLaptop() };
    // ...
}
```
*   **Implementation**: Because CSOD returns inconsistent type labels (e.g., "Online Class", "E-Learning", "Web-based Training"), this function uses fuzzy string matching on normalized strings to group them into 5 standard UI categories.

### 3.3. Advanced Action Determination
**Code Snippet:**
```javascript
if (tRawNorm.includes("standard operating procedures")) return "Sign";
if (statusNorm.includes("pending completion signature")) return "Sign";
```
*   **Logic**: This block determines the primary user interaction. It prioritizes "Sign" (for compliance documents) over "Launch" (for courses), even if the training type is the same. It scans both the title and the status to make this decision.

---

## 4. UI Rendering & Interaction Logic

### 4.1. The "Part Of" Curriculum Resolution (`derivePartOf`)
**Code Snippet:**
```javascript
function derivePartOf(item) {
    const parent = item.ParentCurriculum || item.parentCurriculum;
    if (parent && parent.title) return [{ title: parent.title, url: parent.url }];
    
    if (typeof item.PartOf === "string") {
        return item.PartOf.split(",").map(s => s.trim());
    }
}
```
*   **Function**: A recursive-style check to see if a course belongs to a larger Curriculum.
*   **UI Impact**: If this returns data, a blue "i" icon is rendered next to the training title.

### 4.2. Sorting Implementation
**Code Snippet:**
```javascript
(function setDueEpoch(row, raw) {
    let epoch = Number.POSITIVE_INFINITY;
    const parsed = Date.parse(raw);
    if (!isNaN(parsed)) epoch = parsed;
    row.dataset.duedate = String(epoch);
})(tr, dueDateRaw);
```
*   **The Problem**: Sorting by date strings (e.g., "01/05/2025") is alphabetically incorrect.
*   **The Solution**: During rendering, every row is tagged with a hidden `data-duedate` attribute containing a Unix timestamp (epoch). The `sortTable` function then performs a simple numeric subtraction on these timestamps for 100% accuracy.

---

## 5. Modal & Accessibility System (Lines 2600+)

### 5.1. Dynamic Modal Injection
**Code Snippet:**
```javascript
function ensurePartOfModal() {
    let modal = document.getElementById("partof-modal");
    if (modal) return modal;
    // ... creates div, content, close button, title
    document.body.appendChild(modal);
}
```
*   **Architecture**: To keep the initial HTML clean, the modal DOM is only generated when the user first clicks an "Info" icon.

### 5.2. WCAG Focus Trap
**Code Snippet:**
```javascript
function trapFocus(e) {
    if (e.key !== "Tab") return;
    if (e.shiftKey) {
        if (document.activeElement === firstFocusable) {
            e.preventDefault(); lastFocusable.focus();
        }
    } else {
        if (document.activeElement === lastFocusable) {
            e.preventDefault(); firstFocusable.focus();
        }
    }
}
```
*   **Purpose**: Prevents the user from "tabbing out" of the modal into the background page. This is a critical requirement for screen reader accessibility.

---

## 6. CSS Engine & Theming
*   **Sticky Columns**: `position: sticky` is used on `th` elements to keep the header visible while scrolling through the `max-height: 420px` table container.
*   **Print Optimization**: A specific `@media print` block removes all UI "noise" (search bars, buttons, carousel) to produce a clean list of training tasks.
*   **Responsive Grid**: The `homepage-grid` uses `grid-template-columns: 1fr 2fr`, where the `2fr` (To-Do list) takes priority on wide screens but stacks vertically on small ones.
