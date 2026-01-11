// script.js (full) - UPDATED
// - Client-only "Part of" info icon: derives curricula from ParentCurriculumTitle
// - Reads LoType (preferred) and falls back to other fields
// - Robust normalization to remove invisible chars / NBSP / BOM
// - Deterministic mapping from type -> icon + action (Curriculum, Online Class, Material, External, Video)
// - Special-case: "Standard Operating Procedures" => "Sign"
// - Hides completed / archived / removed items
// - Per-row debug logs to help diagnose mismatches
// - Injected CSS + modal helpers for "Part of" popup
// - Uses GET /getTranscript?username=<user>

// -------- UI: Search toggle + filtering --------
document.addEventListener("DOMContentLoaded", function () {
  const toggleIcon = document.getElementById("searchToggle");
  const searchBox = document.getElementById("searchBox");
  const input = document.getElementById("searchTranscript");
  const table = document.getElementById("pnlMyTraining");
  if (!table) {
    console.warn("Transcript table not found (pnlMyTraining).");
    return;
  }

  // Inject styles & ensure modal exists for "Part of"
  injectInfoIconStyles();
  ensurePartOfModal();

  // Toggle search box visibility
  toggleIcon?.addEventListener("click", function () {
    if (searchBox.style.display === "inline-block") {
      searchBox.style.display = "none";
      toggleIcon.style.display = "inline";
      input.value = "";
      resetRows();
    } else {
      searchBox.style.display = "inline-block";
      toggleIcon.style.display = "none";
      input.focus();
    }
  });

  // Close search box on outside click
  document.addEventListener("click", function (event) {
    const isClickInside =
      (searchBox && searchBox.contains(event.target)) ||
      (toggleIcon && toggleIcon.contains(event.target));
    if (!isClickInside && searchBox.style.display === "inline-block") {
      searchBox.style.display = "none";
      toggleIcon.style.display = "inline";
      input.value = "";
      resetRows();
    }
  });

  // Search filter input
  input?.addEventListener("keyup", function () {
    const filter = this.value.toLowerCase();
    const rows = table.getElementsByTagName("tr");
    for (let i = 1; i < rows.length; i++) {
      const text = rows[i].innerText.toLowerCase();
      rows[i].style.display = text.includes(filter) ? "" : "none";
    }
  });

  function resetRows() {
    const rows = table.getElementsByTagName("tr");
    for (let i = 1; i < rows.length; i++) {
      rows[i].style.display = "";
    }
  }

  // Load data once DOM is ready
  window.addEventListener("message", (e) => {
    if (e.origin !== "https://jnj3-data-pilot.csod.com") return;

    if (e.data?.type === "USER_CONTEXT") {
      const userId = e.data.userID;
      console.log(e);
      console.log("Received userId from CSOD:", userId);
      sessionStorage.setItem("userId", userId);

      // ✅ backend call ONLY here
      const user = Number(sessionStorage.getItem("userId"));

      loadTranscriptData(user);
    }
  });
  // user = Number(sessionStorage.getItem("userId"));
  // loadTranscriptData(user)
});

// Full page reload every 5 minutes (preserved behavior)
// setInterval(() => {
//   location.reload();
// }, 300000);

// -------- Sorting helpers --------
function updateBodyScrollToggle() {
  const wrapper = document.getElementById("tableScroll");
  const tbody = document.getElementById("trainingTableBody");
  const count = tbody.querySelectorAll("tr").length;
  if (count > 12) {
    wrapper.classList.add("has-scroll");
  } else {
    wrapper.classList.remove("has-scroll");
    wrapper.style.maxHeight = "";
  }
}

// -------- Data loader & rendering --------
async function loadTranscriptData(userID) {
  let externalID = "";

  // const API_BASE = "http://localhost:9001"; // update if needed
  // const userID = "TruptiM";                 // update if needed
  const tableBody = document.getElementById("trainingTableBody");
  if (!tableBody) {
    console.warn("trainingTableBody element not found.");
    return;
  }

  tableBody.innerHTML = "<tr><td colspan='4'>Loading...</td></tr>";

  try {
    if (Number.isInteger(userID)) {
      const url = `/getTranscript?userID=${parseInt(userID, 10)}`;
      const response = await fetch(url);

      if (!response.ok) {
        console.log(response);
        throw new Error(`Transcript API Failed${response.status}`);
      }
      const v1Data = await response.json();
      const results = v1Data?.data?.results;
      if (!results || !results[0].externalId) {
        throw new Error(`externalid not found in v1 response`);
      }
      console.log(results);
      console.log("Result Not found");
      externalID = results[0].externalId;
    }
    // ✅ Use 'username' (server expects this)
    console.log("Reached and script updated");
    console.log("Legacy:", externalID);
    console.log("V1:", userID);
    const url =
      "/gettasks?externalID=" +
      encodeURIComponent(externalID) +
      "&userID=" +
      parseInt(userID, 10);
    const response = await fetch(url, {
      method: "GET",
      credentials: "omit",
      cache: "no-store",
      headers: { Accept: "application/json" },
    });

    if (!response.ok) {
      const text = await response.text().catch(() => "");
      console.error(
        "API returned non-OK status:",
        response.status,
        text.slice(0, 1000),
      );
      tableBody.innerHTML = `<tr><td colspan='4'>Error loading data (server ${response.status}). See console.</td></tr>`;
      return;
    }

    const contentType = response.headers.get("content-type") || "";
    if (!contentType.includes("application/json")) {
      const body = await response.text().catch(() => "");
      console.error(
        "Unexpected response content-type:",
        contentType,
        "body:",
        body.slice(0, 1000),
      );
      tableBody.innerHTML = `<tr><td colspan='4'>Error loading data (invalid format). See console.</td></tr>`;
      return;
    }

    const payload = await response.json();

    // Try to find the actual transcripts array in several possible shapes
    const csod = payload.csod || payload;
    console.debug("CSOD parsed object:", csod);
    let transcripts = [];
    if (csod && csod.data && Array.isArray(csod.data.results)) {
      transcripts = csod.data.results;
    } else if (csod && Array.isArray(csod.data)) {
      csod.data.forEach((d) => {
        if (Array.isArray(d.Transcripts)) transcripts.push(...d.Transcripts);
        else if (Array.isArray(d.results)) transcripts.push(...d.results);
        else if (Array.isArray(d)) transcripts.push(...d);
      });
    } else if (csod && Array.isArray(csod)) {
      transcripts = csod;
    } else if (csod && Array.isArray(csod.Transcripts)) {
      transcripts = csod.Transcripts;
    } else if (csod && csod.data && Array.isArray(csod.data)) {
      transcripts = csod.data.flatMap((d) =>
        Array.isArray(d.Transcripts) ? d.Transcripts : [],
      );
    } else {
      const found = [];
      (function findItems(obj) {
        if (!obj || typeof obj !== "object") return;
        if (obj.Title || obj.title || obj.learningTitle || obj.LoType) {
          found.push(obj);
          return;
        }
        for (const k of Object.keys(obj)) findItems(obj[k]);
      })(csod);
      transcripts = found;
    }

    tableBody.innerHTML = "";

    // Normalizer: remove BOM/zero-width/NBSP, collapse whitespace, lowercase
    function normalize(s) {
      if (s == null) return "";
      return String(s)
        .replace(/[\uFEFF\u200B\u200C\u200D\u00A0]/g, " ")
        .replace(/[\u0000-\u001F\u007F-\u009F]/g, " ")
        .replace(/[^\S\r\n]+/g, " ")
        .trim()
        .toLowerCase();
    }

    // Hide completed/archived/removed items
    function isHiddenItem(item) {
      if (!item || typeof item !== "object") return false;
      if (
        item.isRemoved === true ||
        String(item.isRemoved).toLowerCase() === "true"
      )
        return true;
      if (
        item.isArchived === true ||
        String(item.isArchived).toLowerCase() === "true"
      )
        return true;

      const status = normalize(
        item.status || item.Status || item.Progress || "",
      );
      const statusGroup = normalize(item.statusGroup || item.StatusGroup || "");
      const completedDateRaw =
        item.completedDate ||
        item.CompletedDate ||
        item.CompletionDate ||
        item.completed ||
        "";
      const hasCompletedDate =
        completedDateRaw !== null &&
        String(completedDateRaw).trim() !== "" &&
        String(completedDateRaw).toLowerCase() !== "null" &&
        String(completedDateRaw).toLowerCase() !== "undefined";

      if (
        status.includes("completed") ||
        statusGroup.includes("completed") ||
        hasCompletedDate
      )
        return true;

      return false;
    }

    // Prefer LoType then other fields when extracting "type"
    function getTypeRaw(item) {
      return (
        item.LoType ||
        item.Lo_Type ||
        item.trainingType ||
        item.training_type ||
        item.Type ||
        item.Training_Type ||
        item.TypeCode ||
        item.LoTypeName ||
        ""
      );
    }

    // Map training type -> display + icon (returns iconHtml string)
    function mapTrainingTypeToIcon(trainingTypeRaw) {
      const s = normalize(trainingTypeRaw || "");
      if (s.includes("curriculum"))
        return { typeDisplay: "Curriculum", iconHtml: svgBooks() };
      if (
        s.includes("online") ||
        s.includes("class") ||
        s.includes("virtual") ||
        s.includes("webinar")
      )
        return { typeDisplay: "Online Class", iconHtml: svgLaptop() };
      if (
        s.includes("material") ||
        s.includes("document") ||
        s.includes("doc") ||
        s.includes("pdf") ||
        s.includes("manual")
      )
        return { typeDisplay: "Material", iconHtml: svgFolder() };
      if (
        s.includes("external") ||
        s.includes("vendor") ||
        s.includes("third party") ||
        s.includes("third-party") ||
        s.includes("externaltraining")
      )
        return { typeDisplay: "External Training", iconHtml: svgGlobeLink() };
      if (s.includes("video"))
        return { typeDisplay: "Video", iconHtml: svgFolder() };
      return { typeDisplay: "Unknown", iconHtml: svgPlaceholder() };
    }

    // Determine action text for a row (returns string or null to skip)
    function determineActionText(item, typeDisplay, trainingTypeRaw, status) {
      if (
        item.isRemoved === true ||
        String(item.isRemoved).toLowerCase() === "true"
      )
        return null;
      if (
        item.isArchived === true ||
        String(item.isArchived).toLowerCase() === "true"
      )
        return null;

      const statusNorm = normalize(status || item.Status || item.status || "");
      const statusGroupNorm = normalize(
        item.statusGroup || item.StatusGroup || "",
      );
      const completedDateRaw =
        item.completedDate ||
        item.CompletedDate ||
        item.CompletionDate ||
        item.completed ||
        "";
      const hasCompletedDate =
        completedDateRaw !== null &&
        String(completedDateRaw).trim() !== "" &&
        String(completedDateRaw).toLowerCase() !== "null" &&
        String(completedDateRaw).toLowerCase() !== "undefined";

      if (
        statusNorm.includes("completed") ||
        statusGroupNorm.includes("completed") ||
        hasCompletedDate
      )
        return "Completed";

      const tRawNorm = normalize(trainingTypeRaw || "");
      const tDisplayNorm = normalize(typeDisplay || "");

      // SPECIAL CASE: Standard Operating Procedures -> Sign
      if (
        tRawNorm.includes("standard operating procedures") ||
        tDisplayNorm.includes("standard operating procedures") ||
        normalize(item.Title || item.learningTitle || "").includes(
          "standard operating procedures",
        )
      ) {
        return "Sign";
      }

      // Prioritized rules
      if (
        tDisplayNorm.includes("curriculum") ||
        tRawNorm.includes("curriculum")
      )
        return "Open Curriculum";

      if (
        tDisplayNorm.includes("online") ||
        tRawNorm.includes("online") ||
        tDisplayNorm.includes("class") ||
        tRawNorm.includes("class") ||
        tDisplayNorm.includes("virtual") ||
        tRawNorm.includes("virtual")
      ) {
        return "Launch";
      }

      if (
        tDisplayNorm.includes("material") ||
        tRawNorm.includes("material") ||
        tDisplayNorm.includes("document") ||
        tRawNorm.includes("document") ||
        tRawNorm.includes("pdf") ||
        tRawNorm.includes("doc")
      ) {
        if (
          statusNorm.includes("pending completion signature") ||
          (statusNorm.includes("pending completion") &&
            statusNorm.includes("signature"))
        ) {
          return "Sign";
        }
        return "Mark Complete";
      }

      if (
        tDisplayNorm.includes("external") ||
        tRawNorm.includes("external") ||
        tRawNorm.includes("vendor") ||
        tRawNorm.includes("third-party") ||
        tRawNorm.includes("third party")
      ) {
        return "Mark Complete";
      }

      if (tDisplayNorm.includes("video") || tRawNorm.includes("video"))
        return "Mark Complete";

      // Fallback: try combined fields
      const combined = [
        item.LoType,
        item.trainingType,
        item.Type,
        item.providerName,
        item.provider,
        item.Provider,
        item.Title,
        item.learningTitle,
        item.trainingVersion,
        item.trainingPurpose,
      ]
        .filter(Boolean)
        .join(" ");
      const combinedNorm = normalize(combined);
      if (combinedNorm.includes("standard operating procedures")) return "Sign";
      if (combinedNorm.includes("curriculum")) return "Open Curriculum";
      if (combinedNorm.includes("online") && combinedNorm.includes("class"))
        return "Launch";
      if (
        combinedNorm.includes("material") ||
        combinedNorm.includes("document") ||
        combinedNorm.includes("pdf")
      )
        return "Mark Complete";
      if (combinedNorm.includes("external") && combinedNorm.includes("vendor"))
        return "Mark Complete";

      // Nothing matched: return View (and log diagnostics)
      try {
        const rawTrainingType = trainingTypeRaw ?? getTypeRaw(item);
        console.debug("ROW DECIDE -> View (no match) - diagnostics:", {
          title: item.Title || item.learningTitle || item.Title,
          rawTrainingType,
          normalizedTrainingType: normalize(rawTrainingType),
          charCodes: Array.from(String(rawTrainingType || "")).map((c) =>
            c.charCodeAt(0),
          ),
          providerName: item.providerName || item.provider || item.Provider,
          status: item.status || item.Status,
        });
      } catch (e) {
        console.debug("ROW DECIDE -> View (no match) - diagnostics error:", e);
      }
      return "View";
    }

    // Update To Do heading based on visible (non-hidden) count
    const visibleCount = transcripts.filter((t) => !isHiddenItem(t)).length;
    const todoHeading = document.getElementById("todoHeadingCount");
    if (todoHeading) {
      todoHeading.textContent = `To Do List(${visibleCount})`;
    }

    // ---- Derive "Part of" curricula list without server PartOf ----
    function derivePartOf(item) {
      // Prefer structured ParentCurriculum from server (title + url + loid)
      const parent = item.ParentCurriculum || item.parentCurriculum;
      if (parent && (parent.title || parent.url)) {
        return [
          {
            title: parent.title || "",
            url: parent.url || null,
            loid: parent.loid || null,
          },
        ];
      }

      // Prefer arrays if server sends them in future
      if (Array.isArray(item.PartOf)) return item.PartOf;
      if (Array.isArray(item.partOf)) return item.partOf;

      // Normalize comma-separated strings
      if (typeof item.PartOf === "string") {
        return item.PartOf.split(",")
          .map((s) => s.trim())
          .filter(Boolean);
      }
      if (typeof item.partOf === "string") {
        return item.partOf
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean);
      }

      // Fall back to a single parent curriculum title (no URL)
      const parentTitle =
        item.ParentCurriculumTitle || item.parentCurriculumTitle || "";
      return parentTitle ? [parentTitle] : [];
    }

    // Render rows
    let anyRendered = false;
    transcripts.forEach((item) => {
      try {
        if (isHiddenItem(item)) return;

        const title =
          item.Title ||
          item.Title ||
          item.learningTitle ||
          item.learning_title ||
          "N/A";
        const status = item.Status || item.status || item.Progress || "";
        const trainingTypeRaw = getTypeRaw(item);
        const { typeDisplay, iconHtml } =
          mapTrainingTypeToIcon(trainingTypeRaw);
        const actionText = determineActionText(
          item,
          typeDisplay,
          trainingTypeRaw,
          status,
        );
        if (actionText === null) return;

        console.debug("ROW MAPPED:", {
          title,
          trainingTypeRaw,
          typeDisplay,
          chosenAction: actionText,
        });

        const tr = document.createElement("tr");
        // --- Title cell with type icon + title + info icon ---
        const tdTitle = document.createElement("td");
        const iconSpan = document.createElement("span");
        iconSpan.className = "training-type-icon";
        iconSpan.setAttribute("aria-hidden", "false");
        iconSpan.innerHTML = iconHtml || "";
        const titleSpan = document.createElement("span");
        titleSpan.className = "training-title";
        titleSpan.textContent = title;
        tdTitle.appendChild(iconSpan);
        tdTitle.appendChild(titleSpan);

        // --- Info icon: only if we can derive at least one curriculum title ---
        const partOf = derivePartOf(item);
        if (partOf.length > 0) {
          const infoBtn = document.createElement("button");
          infoBtn.type = "button";
          infoBtn.className = "info-icon";
          infoBtn.setAttribute("aria-label", `Part of curricula for ${title}`);
          infoBtn.title = "Part of";
          infoBtn.textContent = "i"; // i in circle
          infoBtn.dataset.partof = JSON.stringify(partOf);

          infoBtn.addEventListener("click", () => openPartOfModal(partOf));
          infoBtn.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              openPartOfModal(partOf);
            }
          });

          tdTitle.appendChild(infoBtn);

          // Keep client-only payload (for fallback)
          infoBtn.dataset.partof = JSON.stringify(partOf);

          // If server provided ParentCurriculum with loid (or reuse item.LoId), wire backend call
          const parent = item.ParentCurriculum || item.parentCurriculum;
          const loidFromParent =
            parent && (parent.loid || parent.loid === item.LoId)
              ? parent.loid || item.LoId
              : null;

          if (loidFromParent) {
            infoBtn.dataset.loid = String(loidFromParent);
            infoBtn.dataset.actorId = item.ActorId
              ? String(item.ActorId)
              : "TruptiM";
          }

          // Prefer backend if we have a loid; else fallback to client-only list
          infoBtn.addEventListener("click", (ev) => {
            // Prevent bubbling to the document-level delegated listener
            ev.stopPropagation();

            // Shared debounce lock with the delegated listener
            if (typeof window !== "undefined") {
              if (window.__partofClickLock) return;
              window.__partofClickLock = true;
              setTimeout(() => {
                window.__partofClickLock = false;
              }, 250);
            }

            const haveServerLoid = !!infoBtn.dataset.loid;
            lastOpener = infoBtn;
            if (haveServerLoid) {
              openPartOfModalFromServer({
                objectId: infoBtn.dataset.loid,
                actorId: infoBtn.dataset.actorId || "TruptiM",
              });
            } else {
              // Client-only fallback: list-only renderer
              openPartOfModal(partOf);
            }
          });

          tdTitle.appendChild(infoBtn);
        }

        // --- Due date cell ---
        const tdDue = document.createElement("td");
        const dueDateRaw =
          item.DueDate ||
          item.dueDate ||
          item.due ||
          item.Due ||
          item.assignedDate ||
          "";
        // tdDue.textContent = formatDateToDDMMYYYY(dueDateRaw);
        //Due Date is true then We are display None
        function isValidDateValue(raw) {
          // Treat booleans and their string forms as invalid/missing
          if (raw === true || raw === false) return false;
          const s = String(raw ?? "")
            .trim()
            .toLowerCase();
          if (!s) return false;
          if (
            s === "true" ||
            s === "false" ||
            s === "null" ||
            s === "undefined"
          )
            return false;

          // If it matches DD/MM/YYYY, it's valid
          if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) return true;

          // Try Date.parse for ISO/native formats
          const parsed = Date.parse(s);
          return !isNaN(parsed);
        }
        //DueDate is None if it is true
        tdDue.textContent = isValidDateValue(dueDateRaw)
          ? formatDateToDDMMYYYY(String(dueDateRaw).trim())
          : "None";

        const tdStatus = document.createElement("td");
        tdStatus.textContent = status;

        const tdAction = document.createElement("td");
        const LaunchUrl =
          item.LaunchUrl || item.LaunchURL || item.Launch || "#";
        const btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = actionText;
        btn.className = "training-action-button action-btn";

        btn.addEventListener("click", (e) => {
          e.stopPropagation();
          window.open(toAbsoluteCsodUrl(LaunchUrl), "_blank", "noopener");
        });

        tdAction.appendChild(btn);

        btn.className = "training-action-button action-btn";
        btn.setAttribute(
          "data-action",
          actionText.toLowerCase().replace(/\s+/g, "-"),
        );
        btn.setAttribute("data-training-type", typeDisplay || "");
        btn.setAttribute("data-title", title);
        anchor.appendChild(btn);
        tdAction.appendChild(anchor);

        tr.appendChild(tdTitle);
        tr.appendChild(tdStatus);
        tr.appendChild(tdDue);
        tr.appendChild(tdAction);

        // Minimal dataset keys for reliable sorting
        tr.dataset.title = String(title || "")
          .toLowerCase()
          .trim();
        tr.dataset.status = String(status || "")
          .toLowerCase()
          .trim();
        (function setDueEpoch(row, raw) {
          const s = String(raw || "").trim();
          let epoch = Number.POSITIVE_INFINITY; // "N/A" -> bottom in ASC
          if (s) {
            const parsed = Date.parse(s); // ISO / native formats
            if (!isNaN(parsed)) {
              epoch = parsed;
            } else {
              const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s); // DD/MM/YYYY
              if (m) {
                const [_, dd, mm, yyyy] = m;
                epoch = Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd));
              }
            }
          }
          row.dataset.duedate = String(epoch);
        })(tr, dueDateRaw);

        tableBody.appendChild(tr);
        anyRendered = true;
      } catch (rowErr) {
        console.error("Error building row for item:", rowErr, item);
      }
    });

    // Toggle scroll: show scrollbar only when more than 12 records
    updateBodyScrollToggle();

    if (!anyRendered) {
      tableBody.innerHTML = `<tr><td colspan="4">Your To Do List is empty</td></tr>`;
    }
  } catch (error) {
    console.error("Error loading transcript:", error);
    if (tableBody) {
      tableBody.innerHTML =
        "<tr><td colspan='4'>Error loading data. Check console and server logs.</td></tr>";
    }
  }
}

// -------- Icon helpers & Date formatter --------
function svgLaptop() {
  return '<svg width="14" height="14" viewBox="0 0 14 14" xmlns="http://www.w3.org/2000/svg"><rect width="14" height="9" fill="gray"/><rect y="9" width="14" height="3" fill="silver"/></svg>';
}
function svgFolder() {
  return '<svg width="14" height="14" viewBox="0 0 14 14" xmlns="http://www.w3.org/2000/svg"><path d="M1 4h4l1 1h7v7H1z" fill="#D4AF37"/></svg>';
}
function svgGlobeLink() {
  return '<svg width="14" height="14" viewBox="0 0 14 14" xmlns="http://www.w3.org/2000/svg"><circle cx="7" cy="7" r="6" fill="#1E90FF"/></svg>';
}
function svgBooks() {
  return '<svg width="14" height="14" viewBox="0 0 14 14" xmlns="http://www.w3.org/2000/svg"><rect width="5" height="14" fill="#8B5A2B"/><rect x="6" width="5" height="14" fill="#7C1F1F"/></svg>';
}
function svgPlaceholder() {
  return '<svg width="14" height="14" viewBox="0 0 14 14" xmlns="http://www.w3.org/2000/svg"><rect width="14" height="14" fill="#D3D3D3"/></svg>';
}
function formatDateToDDMMYYYY(dateStr) {
  if (!dateStr) return "N/A";
  const s = String(dateStr).trim();
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) return s;
  const hasTimezone = /[zZ][\+\-]\d{2}:\d{2}[\+\-]\d{4}$/.test(s);
  const d = new Date(s);
  if (isNaN(d.getTime())) return s === "" ? "N/A" : s;
  const day = hasTimezone ? d.getUTCDate() : d.getDate();
  const month = (hasTimezone ? d.getUTCMonth() : d.getMonth()) + 1;
  const year = hasTimezone ? d.getUTCFullYear() : d.getFullYear();
  const pad = (n) => n.toString().padStart(2, "0");
  return `${pad(day)}/${pad(month)}/${year}`;
}

let sortState = {
  title: "asc",
  status: "asc",
  dueDate: "asc",
};

function clearSvg() {
  document.querySelectorAll(".sort-svg").forEach((svg) => {
    svg.classList.remove("asc", "desc", "visible");
    svg.classList.add("hidden");
  });
}

function sortTable(column, th) {
  const tbody = document.getElementById("trainingTableBody");
  const rows = Array.from(tbody.querySelectorAll("tr"));

  rows.sort((a, b) => {
    if (column === "title") {
      return sortState.title === "asc"
        ? a.dataset.title.localeCompare(b.dataset.title)
        : b.dataset.title.localeCompare(a.dataset.title);
    }
    if (column === "status") {
      if (a.dataset.status !== b.dataset.status) {
        return sortState.status === "asc"
          ? a.dataset.status.localeCompare(b.dataset.status)
          : b.dataset.status.localeCompare(a.dataset.status);
      }
      // tie-breaker by due date (numeric epoch)
      const ad = Number(a.dataset.duedate),
        bd = Number(b.dataset.duedate);
      return ad - bd;
    }
    if (column === "dueDate") {
      const ad = Number(a.dataset.duedate),
        bd = Number(b.dataset.duedate);
      return sortState.dueDate === "asc" ? ad - bd : bd - ad;
    }
  });

  clearSvg();
  const svg = th.querySelector(".sort-svg");
  if (!svg) return;
  svg.classList.remove("hidden");
  svg.classList.add("visible");
  if (sortState[column] === "asc") {
    svg.classList.add("asc");
    sortState[column] = "desc";
  } else {
    svg.classList.add("desc");
    sortState[column] = "asc";
  }

  tbody.innerHTML = "";
  rows.forEach((row) => tbody.appendChild(row));
  updateBodyScrollToggle();
}

// -------- PartOf Modal (created dynamically) --------
function injectInfoIconStyles() {
  if (document.getElementById("info-icon-styles")) return;
  const style = document.createElement("style");
  style.id = "info-icon-styles";
  style.textContent = `
  /* Info icon (i in a circle) */
  .info-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 24px; /* bigger touch target */
    height: 24px;
    margin-left: 6px;
    border-radius: 50%;
    border: 2px solid #3529b1ff;
    color: #1331ccff;
    font-size: 12px;
    font-weight: 600;
    background: white;
    cursor: pointer;
    line-height: 1;
  }
  .info-icon:hover { background: #eef3ff; }
  /* Modal overlay */
  .modal {
    position: fixed;
    inset: 0;
    background: rgba(0,0,0,0.4);
    display: none;
    align-items: center;
    justify-content: center;
    z-index: 2147483646; /* very high to beat any overlay */
    pointer-events: auto; /* ensure clicks are accepted */
  }
  .modal[aria-hidden="false"] { display: flex; }
  .modal-content {
    position: relative;
    background: #fff;
    padding: 16px 20px;
    border-radius: 8px;
    min-width: 280px;
    max-width: 520px;
    box-shadow: 0 10px 24px rgba(0,0,0,0.2);
    z-index: 2147483647; /* clickable above overlay */
    pointer-events: auto; /* ensure clicks are accepted */
  }
  .modal-content h3 { margin: 0 0 10px; }
  .modal-content ul { margin: 10px 0 0; padding-left: 18px; }
  .close-btn { float: right; border: none; background: transparent; font-size: 20px; cursor: pointer; }
  /* Clickable curriculum titles */
  .partof-link {
    color: #1331ccff;
    text-decoration: none;
    pointer-events: auto;
  }
  .modal-content a { pointer-events: auto !important; } /* override any global CSS */
  .partof-link:hover,
  .partof-link:focus {
    text-decoration: underline;
    outline: none;
  }
  .partof-link:focus {
    outline: 2px solid #1331ccff;
    outline-offset: 2px;
  }
  /* Make the whole list item clickable (larger hit area) */
  .clickable-li { cursor: pointer; }
  .clickable-li:hover { text-decoration: underline; }
  /* Status/Error inside modal */
  .partof-status { margin: 6px 0 10px; color: #666; font-size: 13px; }
  .partof-error { margin: 6px 0 10px; color: #c0392b; font-size: 13px; }
  `;
  document.head.appendChild(style);
}

// ---- PartOf Modal (NO header link; list-only) ----
function ensurePartOfModal() {
  let modal = document.getElementById("partof-modal");
  if (modal) return modal;
  modal = document.createElement("div");
  modal.id = "partof-modal";
  modal.className = "modal";
  modal.setAttribute("aria-hidden", "true");
  modal.setAttribute("role", "dialog");
  modal.setAttribute("aria-labelledby", "partof-title");
  modal.setAttribute("aria-modal", "true");

  const content = document.createElement("div");
  content.className = "modal-content";
  content.setAttribute("role", "document");

  const closeBtn = document.createElement("button");
  closeBtn.className = "close-btn";
  closeBtn.type = "button";
  closeBtn.setAttribute("aria-label", "Close");
  closeBtn.textContent = "×";

  // Static title only (no header link)
  const titleEl = document.createElement("h3");
  titleEl.id = "partof-title";
  titleEl.textContent = "Part of";

  const statusEl = document.createElement("p");
  statusEl.id = "partof-status";
  statusEl.className = "partof-status";
  statusEl.style.display = "none";
  statusEl.setAttribute("aria-live", "polite");

  const errorEl = document.createElement("p");
  errorEl.id = "partof-error";
  errorEl.className = "partof-error";
  errorEl.style.display = "none";
  errorEl.setAttribute("aria-live", "assertive");

  const list = document.createElement("ul");
  list.id = "partof-list";

  content.append(closeBtn, titleEl, statusEl, errorEl, list);
  modal.appendChild(content);
  document.body.appendChild(modal);
  return modal;
}

// ---- Helpers ----

const CSOD_BASE = "https://jnj3-data-pilot.csod.com";

function toAbsoluteCsodUrl(u) {
  if (!u) return "#";
  const s = String(u).trim();
  if (s.startsWith("http://") || s.startsWith("https://")) return s;
  if (s.startsWith("/")) return CSOD_BASE.replace(/\/+$/, "") + s;
  return CSOD_BASE.replace(/\/+$/, "") + "/" + s.replace(/^\/+/, "");
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function escapeHtml(input) {
  // Robust single-pass escaping for HTML
  const s = String(input ?? "");
  const map = { "&": "&", "<": "<", ">": ">", '"': '"', "'": "&#39;" };
  return s.replace(/[&<>\"']/g, (ch) => map[ch]);
}

function normalizeCurricula(items) {
  if (!Array.isArray(items)) return [];
  return items.map((item) => {
    if (typeof item === "string") return { title: item, url: null };
    if (item && typeof item === "object") {
      const title = item.title ?? item.name ?? item.text ?? "";
      const url = item.url ?? item.href ?? item.link ?? null;
      const loid = item.loid ?? null;
      return {
        title: String(title ?? ""),
        url: url ? String(url) : null,
        loid,
      };
    }
    return { title: "", url: null };
  });
}

// ---- Globals for request control & focus restore ----
let currentPartOfController = null;
let lastOpener = null;

// ---- OPEN MODAL: list-only rendering (no header) ----
function openPartOfModal(curriculaTitles) {
  const modal = ensurePartOfModal();
  const content = modal.querySelector(".modal-content");
  const list = modal.querySelector("#partof-list");
  const closeBtn = modal.querySelector(".close-btn");
  const statusEl = modal.querySelector("#partof-status");
  const errorEl = modal.querySelector("#partof-error");
  const titleEl = modal.querySelector("#partof-title");

  // clear status/error
  statusEl.style.display = "none";
  errorEl.style.display = "none";
  errorEl.textContent = "";

  // List-only rendering
  list.innerHTML = "";
  const items = normalizeCurricula(curriculaTitles);

  if (items.length) {
    for (const { title, url } of items) {
      const li = document.createElement("li");
      if (url) {
        li.classList.add("clickable-li");
        const a = document.createElement("a");
        a.textContent = title || "";
        a.href = url;
        a.className = "partof-link";
        a.setAttribute = ("target", "_blank");
        a.setAttribute = ("rel", "noopener");
        // Ensure anchor navigates even if default is blocked
        a.addEventListener("click", (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          console.log("[PartOf] List link clicked:", a.href);
          closeBtn.click();
          window.open(a.href, "_blank", "noopener"); // same tab
        });
        // Make whole list item clickable (larger hit area)
        li.addEventListener("click", (ev) => {
          ev.preventDefault();
          ev.stopPropagation();
          console.log("[PartOf] List item clicked:", url);
          closeBtn.click();
          window.location.href = url;
        });
        li.appendChild(a);
      } else {
        li.textContent = title || "";
      }
      list.appendChild(li);
    }
  } else {
    const li = document.createElement("li");
    li.textContent = "Not part of any curriculum";
    list.appendChild(li);
  }

  // Title remains static (no header link)
  titleEl.textContent = "Part of";

  // Open
  const previouslyFocused = document.activeElement;
  lastOpener =
    previouslyFocused && previouslyFocused instanceof HTMLElement
      ? previouslyFocused
      : null;
  modal.setAttribute("aria-hidden", "false");
  modal.style.display = "flex";
  closeBtn.focus();

  // Lock background scroll
  const prevBodyOverflow = document.body.style.overflow;
  document.body.style.overflow = "hidden";

  // Focus trap
  const focusable = content.querySelectorAll(
    'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
  );
  const firstFocusable = focusable[0];
  const lastFocusable = focusable[focusable.length - 1];
  function trapFocus(e) {
    if (e.key !== "Tab") return;
    if (!focusable.length) return;
    if (e.shiftKey) {
      if (document.activeElement === firstFocusable) {
        e.preventDefault();
        lastFocusable.focus();
      }
    } else {
      if (document.activeElement === lastFocusable) {
        e.preventDefault();
        firstFocusable.focus();
      }
    }
  }
  function close() {
    modal.setAttribute("aria-hidden", "true");
    modal.style.display = "none";
    document.body.style.overflow = prevBodyOverflow || "";
    closeBtn.removeEventListener("click", close);
    modal.removeEventListener("click", backdropClose);
    document.removeEventListener("keydown", escClose);
    document.removeEventListener("keydown", trapFocus);
    // Cancel any in-flight request
    if (currentPartOfController) {
      currentPartOfController.abort();
      currentPartOfController = null;
    }
    // Restore focus to opener
    if (lastOpener && typeof lastOpener.focus === "function") {
      lastOpener.focus();
    }
  }
  function backdropClose(e) {
    if (e.target === modal) close();
  }
  function escClose(e) {
    if (e.key === "Escape") close();
  }
  closeBtn.addEventListener("click", close);
  modal.addEventListener("click", backdropClose);
  document.addEventListener("keydown", escClose);
  document.addEventListener("keydown", trapFocus);
}

// ---- Client helper: call your backend /partof ----
async function openPartOfModalFromServer({
  objectId,
  actorId = "TruptiM",
  originBase = "",
}) {
  const modal = ensurePartOfModal();
  const statusEl = modal.querySelector("#partof-status");
  const errorEl = modal.querySelector("#partof-error");
  const list = modal.querySelector("#partof-list");

  // Validate objectId
  if (!objectId || typeof objectId !== "string" || !objectId.trim()) {
    openPartOfModal([]); // will render "Not part of any curriculum"
    errorEl.textContent = "Missing or invalid curriculum ID.";
    errorEl.style.display = "block";
    return;
  }

  // Cancel prior request if any
  if (currentPartOfController) {
    currentPartOfController.abort();
  }
  currentPartOfController = new AbortController();

  // Show modal immediately with loading status
  list.innerHTML = "";
  errorEl.style.display = "none";
  errorEl.textContent = "";
  statusEl.textContent = "Loading…";
  statusEl.style.display = "block";
  modal.setAttribute("aria-hidden", "false");
  modal.style.display = "flex";

  // Lock background scroll while loading (will be kept until close)
  const prevOverflow = document.body.style.overflow;
  document.body.style.overflow = "hidden";

  try {
    const qs = new URLSearchParams({ objectId, actorId }).toString();
    const res = await fetch(`/partof?${qs}`, {
      credentials: "include",
      signal: currentPartOfController.signal,
    });
    if (!res.ok) throw new Error(`Server /partof error ${res.status}`);
    const data = await res.json();
    statusEl.style.display = "none";

    // Extract and validate
    let url = (data?.url ?? "").toString().trim();
    const title = (data?.title ?? "").toString().trim();

    console.log("[PartOf] server response:", { title, url });

    // Normalize ONLY if the URL is relative (starts with '/')
    if (
      !originBase &&
      typeof window !== "undefined" &&
      window.location &&
      url.startsWith("/")
    ) {
      originBase = window.location.origin;
    }
    if (originBase && url.startsWith("/")) {
      url = originBase.replace(/\/+$/, "") + url;
    }

    const hasUrl = url.length > 0;

    // Render as a single list item (no header)
    const payload = [{ title, url: hasUrl ? url : null }];
    console.log("[PartOf] modal input:", payload);
    openPartOfModal(payload);
  } catch (err) {
    if (err.name === "AbortError") return; // new request took over
    console.error("Failed to fetch PartOf from server:", err);
    statusEl.style.display = "none";
    errorEl.textContent = "Failed to load. Please try again.";
    errorEl.style.display = "block";
  } finally {
    // Keep scroll locked until user closes modal (handled in close())
  }
}

// ---- Event delegation for info-icon with data-loid (uses shared lock) ----
injectInfoIconStyles();
document.addEventListener("click", (e) => {
  const btn = e.target.closest(".info-icon[data-loid]");
  if (!btn) return;

  // Shared debounce lock
  if (typeof window !== "undefined") {
    if (window.__partofClickLock) return;
    window.__partofClickLock = true;
    setTimeout(() => {
      window.__partofClickLock = false;
    }, 250);
  }

  const objectId = (btn.dataset.loid || "").trim(); // curriculum LOID (GUID)
  const actorId = (btn.dataset.actorId || "TruptiM").trim();
  lastOpener = btn;
  openPartOfModalFromServer({ objectId, actorId });
});

// -------- CONSOLIDATED DASHBOARD LOGIC (APPENDED) --------

document.addEventListener("DOMContentLoaded", function () {
  // --- 1. Marketing Carousel Logic ---
  const slidesContainer = document.getElementById("slides");
  const dots = document.querySelectorAll(".dot-btn");
  let slideIndex = 0;
  let timer = null;
  const interval = 4000;

  function showSlide(index) {
    if (!slidesContainer) return;
    const totalSlides = slidesContainer.querySelectorAll(".slide-page").length;
    if (index >= totalSlides) slideIndex = 0;
    else if (index < 0) slideIndex = totalSlides - 1;
    else slideIndex = index;

    slidesContainer.style.transform = `translateX(-${slideIndex * 100}%)`;

    if (dots.length > 0) {
      dots.forEach((dot, i) => {
        dot.classList.toggle("active", i === slideIndex);
      });
    }
  }

  function startAutoSlide() {
    if (timer) clearInterval(timer);
    timer = setInterval(() => showSlide(slideIndex + 1), interval);
  }

  if (slidesContainer) {
    showSlide(0);
    startAutoSlide();

    dots.forEach((dot, i) => {
      dot.addEventListener("click", () => {
        showSlide(i);
        startAutoSlide();
      });
    });

    const carouselEl = document.getElementById("carousel");
    if (carouselEl) {
      carouselEl.addEventListener("mouseenter", () => clearInterval(timer));
      carouselEl.addEventListener("mouseleave", startAutoSlide);
    }
  }

  // --- 2. Manager Role Visibility Logic ---
  const htSpan = document.getElementById("ht");
  if (htSpan) {
    const isManagerData = htSpan.getAttribute("data-welcome-page-manager");
    const isManager =
      isManagerData === "True" ||
      isManagerData === "true" ||
      (isManagerData &&
        isManagerData.indexOf("{") === -1 &&
        isManagerData !== "False");

    document.querySelectorAll(".mgrOnly").forEach((el) => {
      el.style.display = isManager ? "" : "none";
    });
  }

  // --- 3. Additional Logic for Context Messages ---
  // This adds a second listener to window to handle the Metrics specifically
  window.addEventListener("message", (e) => {
    if (e.origin !== "https://jnj3-data-pilot.csod.com") return;
    if (e.data?.type === "USER_CONTEXT") {
      const userId = e.data.userID;
      showTranscriptCounts(userId);
    }
  });

  // Check if user is already in session to trigger metrics immediately
  const savedId = sessionStorage.getItem("userId");
  if (savedId) {
    showTranscriptCounts(savedId);
  }
});

/**
 * FETCH METRICS: Counts for Past Due, Due Soon, and Completed
 */
async function showTranscriptCounts(userID) {
  try {
    const response = await fetch(
      `/getTranscript?userID=${encodeURIComponent(userID)}`,
    );
    if (!response.ok) throw new Error("Metrics API failed");

    const payload = await response.json();
    const results = payload.data?.results || [];

    let pastDue = 0;
    let dueSoon = 0;
    let completed = 0;

    results.forEach((item) => {
      const status = (item.status || "").toLowerCase();
      const group = item.statusGroup || "";

      if (group === "Completed") {
        completed++;
      } else if (status.includes("past due")) {
        pastDue++;
      } else if (group === "In Progress") {
        dueSoon++;
      }
    });

    const pdEl = document.getElementById("pastDueValue");
    const dsEl = document.getElementById("dueSoonValue");
    const cpEl = document.getElementById("completedValue");

    if (pdEl) pdEl.textContent = pastDue;
    if (dsEl) dsEl.textContent = dueSoon;
    if (cpEl) cpEl.textContent = completed;
  } catch (err) {
    console.error("Metrics load error:", err);
  }
}
