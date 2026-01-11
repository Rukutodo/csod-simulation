// GLOBAL CONFIGURATION
const CSOD_BASE_URL = "https://jnj3-data-pilot.csod.com";
const PROFILE_KEY = "CSOD_USER_PROFILE";
const METRICS_KEY = "CSOD_METRICS_DATA";

// Global controllers for PartOf functionality
let currentPartOfController = null;
let lastOpener = null;

// -------- RESPONSIVENESS --------
const resizeObserver = new ResizeObserver(entries => {
    for (let entry of entries) {
        checkResponsiveness();
    }
});

function checkResponsiveness() {
    console.groupCollapsed("[Dashboard] Responsiveness Check");
    const iframeWidth = document.documentElement.clientWidth;
    const realViewportWidth = (window.visualViewport) ? window.visualViewport.width : window.innerWidth;
    const width = Math.min(iframeWidth, realViewportWidth);

    console.log("Effective Width:", Math.round(width) + "px");
    console.log("Tablet Mode:", width < 1024);
    console.log("Mobile Mode:", width < 768);

    document.body.classList.toggle("tablet-mode", width < 1024);
    document.body.classList.toggle("mobile-mode", width < 768);
    console.groupEnd();
}

// -------- QUICK LINKS & INITIALIZATION --------
document.addEventListener("DOMContentLoaded", function () {
    // 1. Responsiveness
    if (window.visualViewport) {
        window.visualViewport.addEventListener('resize', checkResponsiveness);
    }
    window.addEventListener('resize', checkResponsiveness);
    resizeObserver.observe(document.documentElement);

    // 2. Training Removal Button Logic
    const flag = document.getElementById("ht-training-removal")?.getAttribute("data-access-training-removal");
    const btn = document.querySelector(".btntest");
    const hasAccess = flag && flag.indexOf("{ ") === -1;
    if (btn) {
        btn.style.display = hasAccess ? "inline-flex" : "none";
    }

    // 3. UI Setup
    initSearch();
    window.ensurePartOfModal();

    // 4. Initial Quick Links check (if data exists)
    updateUIPersonalization();
    updateQuickLinks();
});

// Listen for "REAL_WIDTH" from Internal Widget
window.addEventListener("message", (e) => {
    if (e.data?.type === "REAL_WIDTH") {
        console.groupCollapsed("[Dashboard] Forced Real Width Update");
        console.log("Forced Real Width:", e.data.width + "px");
        const width = e.data.width;
        document.body.classList.toggle("tablet-mode", width < 1024);
        document.body.classList.toggle("mobile-mode", width < 768);
        console.groupEnd();
    }
});

// -------- DATA LOADING & MESSAGING --------
window.addEventListener("message", (e) => {
    if (e.origin !== "http://localhost:9000" && e.origin !== "https://jnj3-data-pilot.csod.com") return;

    if (e.data?.type === "USER_CONTEXT") {
        console.log("[Dashboard] Received USER_CONTEXT data:", e.data);
        setTimeout(() => {
            const newUserId = String(e.data.userID);

            // Identity Guard
            const storedProfileRaw = localStorage.getItem(PROFILE_KEY);
            if (storedProfileRaw) {
                try {
                    const oldProfile = JSON.parse(storedProfileRaw);
                    if (String(oldProfile.userId) !== newUserId) {
                        console.warn("[Identity Guard] User Switch Detected. Clearing stale cache.");
                        localStorage.removeItem(PROFILE_KEY);
                        localStorage.removeItem(METRICS_KEY);
                        // Reset UI
                        const els = {
                            name: document.getElementById("userName"),
                            pd: document.getElementById("pastDueValue"),
                            ds: document.getElementById("dueSoonValue"),
                            cp: document.getElementById("completedValue")
                        };
                        if (els.name) els.name.textContent = "Syncing Profile...";
                        if (els.pd) els.pd.textContent = "-";
                        if (els.ds) els.ds.textContent = "-";
                        if (els.cp) els.cp.textContent = "-";
                    }
                } catch (err) {
                    localStorage.removeItem(PROFILE_KEY);
                }
            }

            sessionStorage.setItem("userId", newUserId);

            const userProfile = {
                userId: newUserId,
                firstName: e.data.firstName,
                lastName: e.data.lastName,
                jobTitle: e.data.jobTitle,
                isManager: e.data.isManager,
            };

            localStorage.setItem(PROFILE_KEY, JSON.stringify(userProfile));

            updateUIPersonalization();
            updateQuickLinks();
            loadTranscriptData(Number(newUserId));
        }, 5000);
    }
});

// -------- CAROUSEL --------
(function initCarousel() {
    const slidesContainer = document.getElementById("slides");
    if (!slidesContainer) return;

    const dots = document.querySelectorAll(".dot-btn");
    let slideIndex = 0;
    let timer;
    const interval = 4000;

    function showSlide(index) {
        const slides = slidesContainer.querySelectorAll(".slide-page");
        if (!slides.length) return;

        slideIndex = (index + slides.length) % slides.length;
        slidesContainer.style.transform = `translateX(-${slideIndex * 100}%)`;

        dots.forEach((dot, i) => dot.classList.toggle("active", i === slideIndex));
    }

    function start() {
        clearInterval(timer);
        timer = setInterval(() => showSlide(slideIndex + 1), interval);
    }

    showSlide(0);
    start();

    dots.forEach((dot, i) => {
        dot.addEventListener("click", () => {
            showSlide(i);
            start();
        });
    });
})();

// -------- UI HELPERS --------
function updateUIPersonalization() {
    const nameEl = document.getElementById("userName");
    if (!nameEl) return;

    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) {
        nameEl.textContent = "Loading Profile...";
        return;
    }

    let profile;
    try { profile = JSON.parse(raw); } catch { return; }

    const { firstName, lastName } = profile || {};
    if (firstName || lastName) {
        nameEl.textContent = `${firstName || ""} ${lastName || ""}`.trim();
    }
}

function updateQuickLinks() {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return;

    let profile;
    try { profile = JSON.parse(raw); } catch { return; }

    const managerRaw = String(profile.isManager || "").trim();
    const isManager = managerRaw === "No";

    document.querySelectorAll(".mgrOnly").forEach((el) => {
        el.style.display = isManager ? "table-cell" : "none";
    });
}

function initSearch() {
    const toggleIcon = document.getElementById("searchToggle");
    const searchBox = document.getElementById("searchBox");
    const input = document.getElementById("searchTranscript");
    const table = document.getElementById("pnlMyTraining");

    if (!toggleIcon || !searchBox || !input || !table) return;

    toggleIcon.addEventListener("click", function () {
        if (searchBox.style.display === "inline-block") {
            searchBox.style.display = "none";
            input.value = "";
            resetRows(table);
        } else {
            searchBox.style.display = "inline-block";
            input.focus();
        }
    });

    document.addEventListener("click", function (event) {
        const isClickInside = searchBox.contains(event.target) || toggleIcon.contains(event.target);
        if (!isClickInside && searchBox.style.display === "inline-block") {
            searchBox.style.display = "none";
            input.value = "";
            resetRows(table);
        }
    });

    input.addEventListener("keyup", function () {
        const filter = this.value.toLowerCase();
        const rows = table.getElementsByTagName("tr");
        for (let i = 1; i < rows.length; i++) {
            const text = rows[i].innerText.toLowerCase();
            rows[i].style.display = text.includes(filter) ? "" : "none";
        }
    });
}

function resetRows(table) {
    const rows = table.getElementsByTagName("tr");
    for (let i = 1; i < rows.length; i++) {
        rows[i].style.display = "";
    }
}

// -------- EXPORT FUNCTIONS (Global scope) --------
window.downloadTodoCSV = function() {
    const rows = document.querySelectorAll("#pnlMyTraining tbody tr");
    let csv = [];
    csv.push(["Title", "Status", "Due Date"].join(","));

    rows.forEach((row) => {
        if (row.style.display === "none") return;
        const cells = row.querySelectorAll("td");
        if (cells.length < 3) return;

        const title = cells[0].innerText.replace(/"/g, '""');
        const status = cells[1].innerText.replace(/"/g, '""');
        const dueDate = cells[2].innerText.replace(/"/g, '""');
        csv.push(`"${title}","${status}","${dueDate}"`);
    });

    if (csv.length === 1) {
        alert("No data to export");
        return;
    }

    const blob = new Blob([csv.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "todo-list.csv";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
};

window.printTodoPDF = function() {
    window.print();
};

// -------- TRANSCRIPT LOGIC --------
window.loadTranscriptData = async function(userID) {
    console.log("[Dashboard] loadTranscriptData called for UserID:", userID);
    let externalID = "";
    const tableBody = document.getElementById("trainingTableBody");
    
    if (!tableBody) return;
    tableBody.innerHTML = "<tr><td colspan='5'><div class='loader'></div></td></tr>";

    try {
        if (Number.isInteger(userID)) {
            console.log("[Dashboard] Fetching V1 Transcript for UserID:", userID);
            const url = `/getTranscript?userID=${parseInt(userID, 10)}`;
            const response = await fetch(url);
            if (!response.ok) throw new Error(`Transcript API Failed${response.status}`);
            
            const v1Data = await response.json();
            console.log("[Dashboard] V1 Transcript loaded:", v1Data);
            const results = v1Data?.data?.results;
            if (!results || !results[0].externalId) throw new Error(`externalid not found in v1 response`);
            externalID = results[0].externalId;
        }

        console.log("[Dashboard] Fetching Tasks for ExternalID:", externalID, "UserID:", userID);
        const url = "/gettasks?externalID=" + encodeURIComponent(externalID) + "&userID=" + parseInt(userID, 10);
        const response = await fetch(url, {
            method: "GET",
            credentials: "omit",
            cache: "no-store",
            headers: { Accept: "application/json" },
        });

        if (!response.ok) {
            tableBody.innerHTML = `<tr><td colspan='5' style="text-align:center;">Unable to load tasks (Status ${response.status})</td></tr>`;
            return;
        }

        const payload = await response.json();
        console.log("[Dashboard] Tasks API loaded:", payload);
        const csod = payload.csod || payload;
        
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
        }

        tableBody.innerHTML = "";
        let anyRendered = false;
        let pastDueCount = 0;
        let dueSoonCount = 0;

        transcripts.forEach((item) => {
            try {
                if (isHiddenItem(item)) return;

                const title = item.Title || item.learningTitle || "N/A";
                const status = item.Status || item.status || item.Progress || "";
                const trainingTypeRaw = getTypeRaw(item);
                const { typeDisplay, iconHtml } = mapTrainingTypeToIcon(trainingTypeRaw);
                const actionText = determineActionText(item, typeDisplay, trainingTypeRaw, status);
                
                if (actionText === null) return;

                const tr = document.createElement("tr");
                const dueDateRaw = item.DueDate || item.dueDate || item.due || item.assignedDate || "";
                const statusGroup = item.statusGroup || item.StatusGroup || "";
                const statusLower = status.toLowerCase();

                let isPastDue = false;
                let isDueSoon = false;

                if (isValidDateValue(dueDateRaw)) {
                    const s = String(dueDateRaw).trim();
                    let dueTime = 0;
                    const parsed = Date.parse(s);
                    if (!isNaN(parsed)) dueTime = parsed;
                    else {
                         const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
                         if (m) dueTime = new Date(m[3], m[2] - 1, m[1]).getTime();
                    }

                    if (dueTime > 0) {
                        const today = new Date(); today.setHours(0,0,0,0);
                        const due = new Date(dueTime); due.setHours(0,0,0,0);
                        const diffDays = Math.ceil((due.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
                        if (diffDays < 0) {
                            isPastDue = true;
                        }
                        else if (diffDays <= 30) {
                            isDueSoon = true;
                        }
                    }
                }

                // Additional checks based on status text/group
                if (statusLower.includes("past due")) isPastDue = true;
                if (!isPastDue && (statusGroup === "In Progress" || statusLower.includes("due soon"))) {
                    isDueSoon = true;
                }

                if (isPastDue) {
                    tr.classList.add("past-due-row");
                    pastDueCount++;
                } else if (isDueSoon) {
                    tr.classList.add("due-soon-row");
                    dueSoonCount++;
                }

                const tdIcon = document.createElement("td");
                tdIcon.innerHTML = iconHtml || "";
                tdIcon.title = typeDisplay || "Training Icon";

                const tdTitle = document.createElement("td");
                const titleLink = document.createElement("a");
                const titleLaunchUrl = item.LaunchUrl || item.LaunchURL || item.Launch || "";
                titleLink.href = titleLaunchUrl ? toAbsoluteCsodUrl(titleLaunchUrl) : `${CSOD_BASE_URL}/phnx/driver.aspx?routename=Social/UniversalProfile/Transcript`;
                titleLink.target = "_blank";
                titleLink.rel = "noopener noreferrer";
                titleLink.textContent = title;
                titleLink.className = "training-title-link";
                tdTitle.appendChild(titleLink);

                const partOf = derivePartOf(item);
                if (partOf.length > 0) {
                    const infoBtn = document.createElement("button");
                    infoBtn.type = "button";
                    infoBtn.className = "info-icon";
                    infoBtn.textContent = "i";
                    
                    const parent = item.ParentCurriculum || item.parentCurriculum;
                    const loidFromParent = parent && (parent.loid || parent.loid === item.LoId) ? parent.loid || item.LoId : null;
                    
                    if (loidFromParent) {
                        infoBtn.dataset.loid = String(loidFromParent);
                        infoBtn.dataset.actorId = item.ActorId ? String(item.ActorId) : "TruptiM";
                    } else {
                         infoBtn.dataset.partof = JSON.stringify(partOf);
                         infoBtn.addEventListener("click", (e) => { e.stopPropagation(); window.openPartOfModal(partOf); });
                    }
                    tdTitle.appendChild(infoBtn);
                }

                const tdDue = document.createElement("td");
                tdDue.textContent = isValidDateValue(dueDateRaw) ? formatDateToMMDDYYYY(String(dueDateRaw).trim()) : "None";

                const tdStatus = document.createElement("td");
                tdStatus.textContent = status;

                const tdAction = document.createElement("td");
                const anchor = document.createElement("a");
                const launchUrl = item.LaunchUrl || item.LaunchURL || item.Launch || "#";

                if (actionText.toLowerCase() === "launch" && typeDisplay.toLowerCase().includes("online")) {
                     anchor.href = "https://jnj.csod.com/LMS/scorm/LaunchLo.aspx?objectId=" + encodeURIComponent(item.LoId);
                     anchor.target = "_top";
                } else if (actionText.toLowerCase() === "mark complete" && typeDisplay.toLowerCase().includes("external")) {
                     anchor.href = `${CSOD_BASE_URL}/LMS/catalog/ExTrainMarkComplete.aspx?exTrainId=` + encodeURIComponent(item.LoId);
                     anchor.target = "_top";
                } else {
                     anchor.href = toAbsoluteCsodUrl(launchUrl);
                     anchor.target = "_blank";
                }
                
                const btn = document.createElement("button");
                btn.type = "button";
                btn.textContent = actionText;
                btn.className = "training-action-button action-btn";
                anchor.appendChild(btn);
                tdAction.appendChild(anchor);

                tr.appendChild(tdIcon);
                tr.appendChild(tdTitle);
                tr.appendChild(tdStatus);
                tr.appendChild(tdDue);
                tr.appendChild(tdAction);

                tr.dataset.title = String(title).toLowerCase().trim();
                tr.dataset.status = String(status).toLowerCase().trim();
                (function setDueEpoch(row, raw) {
                    const s = String(raw || "").trim();
                    let epoch = Number.POSITIVE_INFINITY;
                    if (s) {
                        const parsed = Date.parse(s);
                        if (!isNaN(parsed)) epoch = parsed;
                        else {
                            const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s);
                            if (m) epoch = Date.UTC(Number(m[3]), Number(m[2]) - 1, Number(m[1]));
                        }
                    }
                    row.dataset.duedate = String(epoch);
                })(tr, dueDateRaw);

                tableBody.appendChild(tr);
                anyRendered = true;
            } catch (err) { console.error(err); }
        });

        updateBodyScrollToggle();
        if (!anyRendered) tableBody.innerHTML = `<tr><td colspan="5">Your To Do List is empty</td></tr>`;
        
        const visibleCount = transcripts.filter(t => !isHiddenItem(t)).length;
        const todoHeading = document.getElementById("todoHeadingCount");
        if (todoHeading) {
            todoHeading.textContent = `To Do List (${visibleCount})`;
        }

        // Update Metrics based on list items
        const pdEl = document.getElementById("pastDueValue");
        const dsEl = document.getElementById("dueSoonValue");
        if (pdEl) pdEl.textContent = pastDueCount;
        if (dsEl) dsEl.textContent = dueSoonCount;

        window.showTranscriptCounts(userID, pastDueCount, dueSoonCount);

    } catch (error) {
        console.error("Error loading transcript:", error);
        if (tableBody) tableBody.innerHTML = "<tr><td colspan='5'>Error loading data.</td></tr>";
    }
}

function updateBodyScrollToggle() {
    const wrapper = document.getElementById("tableScroll");
    const tbody = document.getElementById("trainingTableBody");
    const count = tbody.querySelectorAll("tr").length;
    if (count > 12) wrapper.classList.add("has-scroll");
    else wrapper.classList.remove("has-scroll");
}

// -------- UTILS & HELPERS --------
function normalize(s) {
    if (s == null) return "";
    return String(s).replace(/[^\S\r\n]+/g, " ").trim().toLowerCase();
}

function isHiddenItem(item) {
    if (String(item.isRemoved).toLowerCase() === "true") return true;
    if (String(item.isArchived).toLowerCase() === "true") return true;
    
    const status = normalize(item.status || item.Status || "");
    const completedDate = item.completedDate || item.CompletedDate || "";
    
    if (status.includes("completed") || (completedDate && String(completedDate).toLowerCase() !== "null")) return true;
    return false;
}

function getTypeRaw(item) {
    return item.LoType || item.trainingType || item.Type || "";
}

function mapTrainingTypeToIcon(raw) {
    const s = normalize(raw);
    if (s.includes("curriculum")) return { typeDisplay: "Curriculum", iconHtml: '<span class="lo-sprite ico-books"></span>' };
    if (s.includes("online") || s.includes("class")) return { typeDisplay: "Online Class", iconHtml: '<span class="lo-sprite ico-laptop"></span>' };
    if (s.includes("material") || s.includes("pdf")) return { typeDisplay: "Material", iconHtml: '<span class="lo-sprite ico-doc"></span>' };
    if (s.includes("external")) return { typeDisplay: "External Training", iconHtml: '<span class="lo-sprite ico-globe"></span>' };
    if (s.includes("test")) return { typeDisplay: "Test", iconHtml: '<span class="lo-sprite ico-test"></span>' };
    return { typeDisplay: "Training", iconHtml: '<span class="lo-sprite ico-unknown"></span>' };
}

function determineActionText(item, typeDisplay, rawType, status) {
    const s = normalize(status);
    const t = normalize(typeDisplay);
    if (s.includes("completed")) return "Completed";
    if (t.includes("curriculum")) return "Open Curriculum";
    if (t.includes("online")) return "Launch";
    if (t.includes("material") && s.includes("signature")) return "Sign";
    if (t.includes("material") || t.includes("external")) return "Mark Complete";
    return "View";
}

function derivePartOf(item) {
    if (item.ParentCurriculum && item.ParentCurriculum.title) return [{ title: item.ParentCurriculum.title, url: item.ParentCurriculum.url }];
    if (Array.isArray(item.PartOf)) return item.PartOf;
    if (typeof item.PartOf === "string") return item.PartOf.split(",");
    return [];
}

function toAbsoluteCsodUrl(u) {
    if (!u) return "#";
    if (u.startsWith("http")) return u;
    return CSOD_BASE_URL + (u.startsWith("/") ? u : "/" + u);
}

function formatDateToMMDDYYYY(s) {
    if (!s) return "N/A";
    if (/^\d{2}\/\d{2}\/\d{4}$/.test(s)) return s; 
    const d = new Date(s);
    if (isNaN(d.getTime())) return s;
    return `${(d.getMonth()+1).toString().padStart(2,'0')}/${d.getDate().toString().padStart(2,'0')}/${d.getFullYear()}`;
}

function isValidDateValue(raw) {
    if (!raw || typeof raw !== "string") return false;
    const s = raw.trim();
    if (s === "true" || s === "false" || s === "None" || s === "N/A" || s.includes("{")) return false;
    return true;
}

// -------- SORTING --------
let sortState = { title: "asc", status: "asc", dueDate: "asc" };

window.sortTable = function(column, th) {
    const tbody = document.getElementById("trainingTableBody");
    const rows = Array.from(tbody.querySelectorAll("tr"));
    
    rows.sort((a, b) => {
        if (column === "title") return sortState.title === "asc" ? a.dataset.title.localeCompare(b.dataset.title) : b.dataset.title.localeCompare(a.dataset.title);
        if (column === "status") return sortState.status === "asc" ? a.dataset.status.localeCompare(b.dataset.status) : b.dataset.status.localeCompare(a.dataset.status);
        if (column === "dueDate") {
            const ad = Number(a.dataset.duedate);
            const bd = Number(b.dataset.duedate);
            return sortState.dueDate === "asc" ? ad - bd : bd - ad;
        }
    });

    document.querySelectorAll(".sort-svg").forEach(svg => { svg.classList.remove("asc", "desc", "visible"); svg.classList.add("hidden"); });
    const svg = th.querySelector(".sort-svg");
    if (svg) {
        svg.classList.remove("hidden");
        svg.classList.add("visible");
        if (sortState[column] === "asc") { svg.classList.add("asc"); sortState[column] = "desc"; }
        else { svg.classList.add("desc"); sortState[column] = "asc"; }
    }
    
    tbody.innerHTML = "";
    rows.forEach(row => tbody.appendChild(row));
};

// -------- MODAL LOGIC --------
window.ensurePartOfModal = function() {
    if (document.getElementById("partof-modal")) return document.getElementById("partof-modal");
    
    const modal = document.createElement("div");
    modal.id = "partof-modal";
    modal.className = "modal";
    modal.setAttribute("aria-hidden", "true");
    modal.innerHTML = `
        <div class="modal-content">
            <button class="close-btn" aria-label="Close">×</button>
            <h3 id="partof-title">Part of</h3>
            <p id="partof-status" class="partof-status" style="display:none"></p>
            <p id="partof-error" class="partof-error" style="display:none"></p>
            <ul id="partof-list"></ul>
        </div>
    `;
    document.body.appendChild(modal);
    
    const closeBtn = modal.querySelector(".close-btn");
    const close = () => { modal.style.display = "none"; modal.setAttribute("aria-hidden", "true"); document.body.style.overflow = ""; };
    
    closeBtn.addEventListener("click", close);
    modal.addEventListener("click", (e) => { if(e.target === modal) close(); });
    return modal;
}

window.openPartOfModal = function(items) {
    const modal = window.ensurePartOfModal();
    const list = modal.querySelector("#partof-list");
    list.innerHTML = "";
    
    const norm = (Array.isArray(items) ? items : []).map(i => typeof i === "string" ? {title: i} : i);
    
    if (norm.length) {
        norm.forEach(i => {
            const li = document.createElement("li");
            if (i.url) {
                const a = document.createElement("a");
                a.href = i.url;
                a.textContent = i.title;
                a.className = "partof-link";
                a.target = "_blank";
                li.appendChild(a);
            } else {
                li.textContent = i.title;
            }
            list.appendChild(li);
        });
    } else {
        list.innerHTML = "<li>Not part of any curriculum</li>";
    }
    
    modal.style.display = "flex";
    modal.setAttribute("aria-hidden", "false");
    document.body.style.overflow = "hidden";
};

window.openPartOfModalFromServer = async function({
    objectId,
    actorId = "TruptiM",
    originBase = "",
}) {
    const modal = window.ensurePartOfModal();
    const statusEl = modal.querySelector("#partof-status");
    const errorEl = modal.querySelector("#partof-error");
    const list = modal.querySelector("#partof-list");

    if (!objectId || typeof objectId !== "string" || !objectId.trim()) {
        window.openPartOfModal([]);
        errorEl.textContent = "Missing or invalid curriculum ID.";
        errorEl.style.display = "block";
        return;
    }

    if (currentPartOfController) currentPartOfController.abort();
    currentPartOfController = new AbortController();

    list.innerHTML = "";
    errorEl.style.display = "none";
    errorEl.textContent = "";
    statusEl.innerHTML = "<div class='loader'></div>";
    statusEl.style.display = "block";
    modal.setAttribute("aria-hidden", "false");
    modal.style.display = "flex";
    document.body.style.overflow = "hidden";

    try {
        const qs = new URLSearchParams({ objectId, actorId }).toString();
        const res = await fetch(`/partof?${qs}`, { credentials: "include", signal: currentPartOfController.signal });
        if (!res.ok) throw new Error(`Server /partof error ${res.status}`);
        const data = await res.json();
        statusEl.style.display = "none";

        let url = (data?.url ?? "").toString().trim();
        const title = (data?.title ?? "").toString().trim();

        if (!originBase && typeof window !== "undefined" && url.startsWith("/")) originBase = window.location.origin;
        if (originBase && url.startsWith("/")) url = originBase.replace(/\/+$/, "") + url;

        window.openPartOfModal([{ title, url: url.length > 0 ? url : null }]);
    } catch (err) {
        if (err.name === "AbortError") return;
        console.error("Failed to fetch PartOf from server:", err);
        statusEl.style.display = "none";
        errorEl.textContent = "Failed to load. Please try again.";
        errorEl.style.display = "block";
    }
}

// -------- METRICS --------
window.showTranscriptCounts = async function(userID, pastDue = 0, dueSoon = 0) {
    try {
        console.log("[Dashboard] Fetching Metrics for UserID:", userID);
        const url = `/getTranscript?userID=${parseInt(userID, 10)}`;
        const response = await fetch(url);
        if (!response.ok) return;
        const json = await response.json();
        
        let completed = 0;
        const results = json.data?.results || [];

        results.forEach(item => {
            if ((item.statusGroup || "") === "Completed") {
                completed++;
            }
        });

        console.log("[Dashboard] Metrics Summary:", { pastDue, dueSoon, completed });

        const cpEl = document.getElementById("completedValue");
        if (cpEl) cpEl.textContent = completed;

        // Sync to LocalStorage for other widgets
        const metricsData = {
            userId: String(userID),
            pastDue: pastDue,
            dueSoon: dueSoon,
            completed: completed,
            timestamp: Date.now(),
        };

        localStorage.setItem(METRICS_KEY, JSON.stringify(metricsData));
        console.log("[Dashboard] Metrics detail saved to localStorage.");

    } catch (e) { console.error("[Dashboard] Error loading metrics:", e); }
}

// Fetch Logic for PartOf Server (Delegated)
document.addEventListener("click", (e) => {
    const btn = e.target.closest(".info-icon[data-loid]");
    if (!btn) return;

    if (typeof window !== "undefined") {
        if (window.__partofClickLock) return;
        window.__partofClickLock = true;
        setTimeout(() => { window.__partofClickLock = false; }, 250);
    }

    const objectId = (btn.dataset.loid || "").trim();
    const actorId = (btn.dataset.actorId || "TruptiM").trim();
    lastOpener = btn;
    window.openPartOfModalFromServer({ objectId, actorId });
});

// IFRAME RESIZE
function syncHeight() {
    const wrapper = document.querySelector('.homepage-grid');
    if (!wrapper) return;
    const height = wrapper.scrollHeight;
    const payload = { messageType: "resize", height: height + 50 };
    console.log("[Dashboard] Sending resize postMessage:", payload);
    window.parent.postMessage(payload, "*");
}
window.addEventListener("load", syncHeight);
window.addEventListener("resize", syncHeight);


