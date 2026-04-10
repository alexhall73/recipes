// Configure marked.js for safe rendering
marked.setOptions({
  breaks: true,
  gfm: true,
});

let currentEventSource = null;

async function generateReport() {
  const zipInput = document.getElementById("zipCode");
  const zipCode = zipInput.value.trim();

  // Validate zip code
  if (!/^\d{5}$/.test(zipCode)) {
    zipInput.style.borderColor = "#e74c3c";
    zipInput.style.animation = "shake 0.4s ease";
    zipInput.addEventListener("animationend", () => {
      zipInput.style.animation = "";
    }, { once: true });
    zipInput.focus();
    return;
  }

  zipInput.style.borderColor = "";

  // Close any existing stream
  if (currentEventSource) {
    currentEventSource.abort();
    currentEventSource = null;
  }

  // Show loading state
  showSection("loadingSection");

  // Disable button
  const btn = document.getElementById("generateBtn");
  btn.disabled = true;

  let markdownBuffer = "";
  let renderTimeout = null;

  function scheduleRender() {
    clearTimeout(renderTimeout);
    renderTimeout = setTimeout(() => {
      const reportContent = document.getElementById("reportContent");
      reportContent.innerHTML = marked.parse(markdownBuffer);
    }, 50);
  }

  try {
    const response = await fetch("/api/boating-report", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ zipCode }),
    });

    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.error || "Failed to connect to the server.");
    }

    // Show report section with empty content
    document.getElementById("reportZipDisplay").textContent = `📍 Zip Code: ${zipCode}`;
    const reportContent = document.getElementById("reportContent");
    reportContent.innerHTML = "";
    reportContent.classList.add("streaming-cursor");
    showSection("reportSection");

    // Read the SSE stream
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop(); // Keep incomplete line in buffer

      for (const line of lines) {
        if (!line.startsWith("data: ")) continue;

        const dataStr = line.slice(6).trim();
        if (!dataStr) continue;

        let data;
        try {
          data = JSON.parse(dataStr);
        } catch {
          continue;
        }

        if (data.error) {
          reportContent.classList.remove("streaming-cursor");
          showError(data.error);
          return;
        }

        if (data.done) {
          reportContent.classList.remove("streaming-cursor");
          clearTimeout(renderTimeout);
          // Final render
          reportContent.innerHTML = marked.parse(markdownBuffer);
          return;
        }

        if (data.text) {
          markdownBuffer += data.text;
          scheduleRender();
          // Keep cursor visible
          reportContent.classList.add("streaming-cursor");
        }
      }
    }

    // Ensure final render if stream ended without done signal
    reportContent.classList.remove("streaming-cursor");
    clearTimeout(renderTimeout);
    reportContent.innerHTML = marked.parse(markdownBuffer);

  } catch (err) {
    console.error("Error:", err);
    showError(err.message || "Unable to generate report. Please check your connection.");
  } finally {
    btn.disabled = false;
  }
}

function showSection(sectionId) {
  const sections = ["inputSection", "loadingSection", "reportSection", "errorSection"];
  sections.forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      if (id === sectionId) {
        el.classList.remove("hidden");
      } else {
        el.classList.add("hidden");
      }
    }
  });
}

function showError(message) {
  document.getElementById("errorMessage").textContent = message;
  showSection("errorSection");
  document.getElementById("generateBtn").disabled = false;
}

function resetForm() {
  showSection("inputSection");
  document.getElementById("zipCode").value = "";
  document.getElementById("reportContent").innerHTML = "";
  document.getElementById("generateBtn").disabled = false;
  document.getElementById("zipCode").focus();
}

// Allow pressing Enter to submit
document.getElementById("zipCode").addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    generateReport();
  }
});

// Only allow digits in zip input
document.getElementById("zipCode").addEventListener("input", (e) => {
  e.target.value = e.target.value.replace(/\D/g, "").slice(0, 5);
  e.target.style.borderColor = "";
});

// Shake animation for invalid input
const style = document.createElement("style");
style.textContent = `
@keyframes shake {
  0%, 100% { transform: translateX(0); }
  20% { transform: translateX(-8px); }
  40% { transform: translateX(8px); }
  60% { transform: translateX(-5px); }
  80% { transform: translateX(5px); }
}
`;
document.head.appendChild(style);
