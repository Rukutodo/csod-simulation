// -----------------------------
// Search + UI logic
// -----------------------------

window.addEventListener("message", (e) => {
  if (e.origin !== "http://localhost:9000") return;

  if (e.data?.type === "USER_CONTEXT") {
    const userId = e.data.userId;

    console.log("Received userId from CSOD:", userId);
    sessionStorage.setItem("userId", userId);

    // ✅ backend call ONLY here
    loadTranscriptData(userId);
  }
});

document.addEventListener("DOMContentLoaded", () => {
  const toggleIcon = document.getElementById("searchToggle");
  const searchBox = document.getElementById("searchBox");
  const input = document.getElementById("searchTranscript");
  const table = document.getElementById("pnlMyTraining");

  if (window === window.top) {
    const fallbackUser = "TruptiM"; // DEV ONLY
    resolvedUserId = fallbackUser;
    sessionStorage.setItem("userId", fallbackUser);

    console.warn("Standalone mode — using fallback user:", fallbackUser);
    loadTranscriptData(resolvedUserId);
  }

  if (!table) {
    console.warn("Transcript table not found: pnlMyTraining");
    return;
  }

  // Toggle search box
  toggleIcon?.addEventListener("click", () => {
    const isHidden =
      searchBox.style.display === "none" || !searchBox.style.display;

    searchBox.style.display = isHidden ? "inline-block" : "none";
    toggleIcon.style.display = isHidden ? "none" : "inline";
    input.value = "";

    if (isHidden) input.focus();
    resetRows(table);
  });

  // Close on outside click
  document.addEventListener("click", (event) => {
    if (
      searchBox.style.display === "inline-block" &&
      !searchBox.contains(event.target) &&
      !toggleIcon.contains(event.target)
    ) {
      searchBox.style.display = "none";
      toggleIcon.style.display = "inline";
      input.value = "";
      resetRows(table);
    }
  });

  // Filter rows
  input.addEventListener("keyup", function () {
    const filter = this.value.toLowerCase();
    const rows = table.querySelectorAll("tbody tr");

    rows.forEach((row) => {
      row.style.display = row.innerText.toLowerCase().includes(filter)
        ? ""
        : "none";
    });
  });

  // Initial load
  // loadTranscriptData();

  // Refresh data every 5 minutes (NO page reload)
  setInterval(loadTranscriptData, 300000);
});

// -----------------------------
// Helpers
// -----------------------------
function resetRows(table) {
  const rows = table.querySelectorAll("tbody tr");
  rows.forEach((row) => (row.style.display = ""));
}

// -----------------------------
// Data loader
// -----------------------------
async function loadTranscriptData(userId) {
  if (!userId) {
    console.warn("loadTranscriptData called without userId");
    userId = "TruptiM";
    return;
  }

  try {
    const response = await fetch(
      `/getTranscript?userID=${encodeURIComponent(userId)}`,
    );

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const result = await response.json();

    // ✔ count alignment
    const count = result.data?.paging?.count || 0;
    const heading = document.getElementById("todoHeadingCount");
    if (heading) heading.textContent = `To Do List (${count})`;

    // ✔ transcript alignment
    const records = result.data?.results || [];
    const tableBody = document.getElementById("trainingTableBody");

    tableBody.innerHTML = "";

    if (records.length === 0) {
      tableBody.innerHTML = `
        <tr>
          <td colspan="4">No training items found.</td>
        </tr>
      `;
      return;
    }

    records.forEach((item) => {
      const tr = document.createElement("tr");

      tr.innerHTML = `
        <td>${item.learningTitle || "N/A"}</td>
        <td>${item.status || "N/A"}</td>
        <td>${
          item.dueDate ? new Date(item.dueDate).toLocaleDateString() : "N/A"
        }</td>
        <td><button disabled>Action</button></td>
      `;

      tableBody.appendChild(tr);
    });
  } catch (err) {
    console.error("Transcript load failed:", err);
  }
}

function notifyHeight() {
  const height = document.documentElement.scrollHeight;
  window.parent.postMessage({ type: "RESIZE_IFRAME", height }, "*");
}

window.addEventListener("load", notifyHeight);
window.addEventListener("resize", notifyHeight);
