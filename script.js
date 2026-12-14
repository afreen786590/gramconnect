
const groups = {
  Village: [
    "Water supply", "Road problems", "Streetlights", "Drainage",
    "Garbage collection", "Electricity", "Other village infrastructure"
  ],
  School: [
    "School bus / transportation", "School drinking water",
    "School toilets / sanitation", "Classroom / laboratory facilities",
    "Teacher / staff concern", "Other school issue"
  ],
  Community: [
    "Public health and sanitation", "Government service difficulty",
    "Public facilities", "Accessibility issue", "Other community service"
  ],
  Other: [
    "General community problem", "Suggestion / request"
  ]
};

const $ = id => document.getElementById(id);

let photoData = [];
let solutionPhotoData = "";
let audioData = "";
let mediaRecorder = null;
let audioChunks = [];
let currentLang = "en";

// HTML SAFETY

function escapeHtml(s = "") {
  return String(s).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

// COMPLAINT ID

function makeId() {
  const token = crypto.randomUUID().slice(0, 8).toUpperCase();
  return "GC-" + new Date().getFullYear() + "-" + token;
}

function statusClass(s = "") {
  return String(s).replace(/\s+/g, "-");
}

// UNIQUE QR CODE FOR EACH COMPLAINT

function createComplaintQR(complaintId) {
  const link = new URL(
    "https://afreen786590.github.io/gramconnect/portal.html"
  );

  link.searchParams.set("track", complaintId);

  const trackingLink = link.toString();

  const qrImage =
    "https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=" +
    encodeURIComponent(trackingLink);

  return {
    link: trackingLink,
    image: qrImage
  };
}

// REMOVE OLD OFFICER SECTION FROM CITIZEN WEBSITE

const oldOfficerSection = $("officer");
if (oldOfficerSection) oldOfficerSection.remove();

document.querySelectorAll('a[href="#officer"]').forEach(link => {
  link.remove();
});

// AUTHENTICATION

async function getCurrentUser() {
  return new Promise(resolve => {
    const unsubscribe = auth.onAuthStateChanged(user => {
      unsubscribe();
      resolve(user);
    });
  });
}

// GET CITIZEN PROFILE

async function getCitizenProfile(user) {
  if (!user || user.isAnonymous !== true) return null;

  const profile = await db.collection("citizens")
    .doc(user.uid)
    .get();

  if (!profile.exists) return null;

  return profile.data();
}

// CATEGORY DROPDOWNS

function fillCategories(group, selectId = "category", selected = "") {
  const sel = $(selectId);
  if (!sel) return;

  sel.innerHTML =
    '<option value="">Select category</option>' +
    (groups[group] || []).map(c =>
      `<option value="${escapeHtml(c)}" ${c === selected ? "selected" : ""}>${escapeHtml(c)}</option>`
    ).join("");
}

if ($("issueGroup")) {
  $("issueGroup").addEventListener("change", function () {
    fillCategories(this.value, "category");
  });
}

if ($("qrGroup")) {
  $("qrGroup").addEventListener("change", function () {
    fillCategories(this.value, "qrCategory");
  });
}

// IMAGE PREVIEW

function readImage(file) {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith("image/")) {
      return reject(Error("Choose an image file."));
    }

    if (file.size > 1024 * 1024) {
      return reject(Error("Each image must be under 1 MB."));
    }

    const reader = new FileReader();

    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(Error("Could not read image."));

    reader.readAsDataURL(file);
  });
}

function showPreviews(container, images) {
  const preview = $(container);
  if (!preview) return;

  preview.innerHTML = "";

  images.forEach(src => {
    const img = document.createElement("img");
    img.src = src;
    img.alt = "Selected photo";
    img.style.maxWidth = "150px";
    img.style.height = "auto";
    preview.appendChild(img);
  });
}

if ($("complaintPhotos")) {
  $("complaintPhotos").addEventListener("change", async e => {
    const input = e.target;
    const files = Array.from(input.files);

    photoData = [];

    if (files.length > 2) {
      alert("You can select a maximum of 2 photos.");
      input.value = "";
      showPreviews("photoPreview", []);
      return;
    }

    try {
      for (const file of files) {
        photoData.push(await readImage(file));
      }

      showPreviews("photoPreview", photoData);

    } catch (err) {
      input.value = "";
      photoData = [];
      showPreviews("photoPreview", []);
      alert(err.message);
    }
  });
}

// VOICE RECORDING

if ($("startRecord")) {
  $("startRecord").addEventListener("click", async () => {
    let stream;

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw Error("Microphone is unavailable. Open using HTTPS or localhost.");
      }

      if (!window.MediaRecorder) {
        throw Error("Your browser does not support audio recording.");
      }

      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true
        }
      });

      audioChunks = [];
      mediaRecorder = new MediaRecorder(stream);

      mediaRecorder.ondataavailable = e => {
        if (e.data.size > 0) audioChunks.push(e.data);
      };

      mediaRecorder.onstop = () => {
        const blob = new Blob(audioChunks, {
          type: mediaRecorder.mimeType || "audio/webm"
        });

        if (blob.size > 700 * 1024) {
          alert("Recording is too large. Record a shorter complaint.");
        } else {
          const reader = new FileReader();

          reader.onload = () => {
            audioData = reader.result;
            $("audioPreview").src = audioData;
            $("audioPreview").hidden = false;
            $("deleteAudio").hidden = false;
            $("recordStatus").textContent = "Recording ready";
          };

          reader.readAsDataURL(blob);
        }

        stream.getTracks().forEach(track => track.stop());
      };

      mediaRecorder.start();

      $("startRecord").disabled = true;
      $("stopRecord").disabled = false;
      $("recordStatus").textContent = "Recording...";

    } catch (err) {
      if (stream) {
        stream.getTracks().forEach(track => track.stop());
      }

      alert("Recording error: " + err.message);
    }
  });
}

if ($("stopRecord")) {
  $("stopRecord").addEventListener("click", () => {
    if (mediaRecorder?.state === "recording") {
      mediaRecorder.stop();
      $("startRecord").disabled = false;
      $("stopRecord").disabled = true;
    }
  });
}

if ($("deleteAudio")) {
  $("deleteAudio").addEventListener("click", () => {
    audioData = "";

    $("audioPreview").removeAttribute("src");
    $("audioPreview").hidden = true;
    $("deleteAudio").hidden = true;
    $("recordStatus").textContent = "No recording";
  });
}

// SUBMIT COMPLAINT

if ($("complaintForm")) {
  $("complaintForm").addEventListener("submit", async e => {
    e.preventDefault();

    if (mediaRecorder?.state === "recording") {
      alert("Stop the voice recording before submitting.");
      return;
    }

    const submitMessage = $("submitMessage");
    submitMessage.textContent = "Checking citizen login...";

    try {
      const user = await getCurrentUser();

      if (!user || user.isAnonymous !== true) {
        submitMessage.textContent =
          "Please register through Citizen Login before submitting.";
        return;
      }

      const profile = await getCitizenProfile(user);

      if (!profile) {
        submitMessage.textContent =
          "Citizen profile not found. Please complete registration first.";
        return;
      }

      const now = new Date().toISOString();

      const item = {
        id: makeId(),
        ownerUid: user.uid,

        name: profile.name,
        phone: profile.phone,

        reporterType: $("reporterType").value,
        group: $("issueGroup").value,
        category: $("category").value,
        area: $("area").value.trim(),
        place: $("place").value.trim(),
        description: $("description").value.trim(),

        photos: [],
        audio: "",
        solutionPhoto: "",
        solutionPhotoURL: "",

        status: "Submitted",
        department: "",
        remarks: "",
        createdAt: now,

        history: [{
          status: "Submitted",
          note: "Complaint received.",
          at: now
        }],

        feedback: ""
      };

      submitMessage.textContent = "Submitting complaint...";

      const ref = db.collection("complaintId").doc(item.id);

      await ref.set(item);

      const savedDoc = await ref.get();

      if (!savedDoc.exists) {
        throw new Error("Complaint was not found after saving.");
      }

      // SHOW COMPLAINT ID ONLY

      submitMessage.innerHTML = `
        <div style="
          padding:15px;
          margin-top:12px;
          background:#eaf7ef;
          border-radius:10px;
          text-align:center;
        ">
          <h3 style="color:#176b45;">
            Complaint submitted successfully!
          </h3>

          <p>Your Complaint ID:</p>

          <h2 style="color:#176b45;">
            ${escapeHtml(item.id)}
          </h2>

          <p>Keep this ID safely to track your complaint.</p>

          <p>
            You can generate your personal QR code in the QR Code section.
          </p>
        </div>
      `;

      $("trackId").value = item.id;

      $("complaintForm").reset();

      photoData = [];
      audioData = "";

      showPreviews("photoPreview", []);

      $("audioPreview").hidden = true;
      $("deleteAudio").hidden = true;
      $("recordStatus").textContent = "No recording";

      fillCategories("", "category");

      renderTrack(item);

    } catch (error) {
      console.error("Complaint submission error:", error);

      submitMessage.textContent =
        "Submission failed. Please check your login and Firebase permissions. " +
        error.message;
    }
  });
}

// DISPLAY COMPLAINT

async function renderTrack(c) {
  if (!c) {
    $("trackResult").innerHTML = "";
    return;
  }

  const solvedPhoto = c.solutionPhotoURL || c.solutionPhoto || "";

  $("trackResult").innerHTML = `
    <article class="result-card">

      <div class="result-top">
        <strong>${escapeHtml(c.id)} • ${escapeHtml(c.category)}</strong>

        <span class="status ${statusClass(c.status)}">
          ${escapeHtml(c.status)}
        </span>
      </div>

      <p><b>Area:</b> ${escapeHtml(c.area || "")}
      ${c.place ? "• " + escapeHtml(c.place) : ""}</p>

      <p>${escapeHtml(c.description || "")}</p>

      <p><b>Department:</b>
      ${escapeHtml(c.department || "Not assigned yet")}</p>

      <p><b>Officer response:</b>
      ${escapeHtml(c.remarks || "No officer update yet")}</p>

      ${solvedPhoto ? `
        <p><b>Solved problem photo:</b></p>
        <img
          src="${escapeHtml(solvedPhoto)}"
          alt="Solved problem"
          style="max-width:220px;width:100%;border-radius:8px;"
        >
      ` : ""}

      <div class="timeline">
        <strong>Progress history</strong>

        ${(c.history || []).map(h => `
          <div class="timeline-item">
            <b>${escapeHtml(h.status)}</b> —
            ${escapeHtml(h.note || "")}
            <br>
            <small>${h.at ? new Date(h.at).toLocaleString() : ""}</small>
          </div>
        `).join("")}
      </div>

    </article>
  `;
}

// TRACK ONLY OWN COMPLAINTS

if ($("trackForm")) {
  $("trackForm").addEventListener("submit", async e => {
    e.preventDefault();

    const id = $("trackId").value.trim();

    if (!id) return;

    $("trackResult").textContent = "Checking your complaint...";

    try {
      const user = await getCurrentUser();

      if (!user || user.isAnonymous !== true) {
        $("trackResult").textContent =
          "Please log in through Citizen Login to track your complaint.";
        return;
      }

      const doc = await db.collection("complaintId").doc(id).get();

      if (!doc.exists) {
        $("trackResult").textContent =
          "No complaint found. Check the ID and try again.";
        return;
      }

      const complaint = doc.data();

      if (complaint.ownerUid !== user.uid) {
        $("trackResult").textContent =
          "This complaint does not belong to your account.";
        return;
      }

      renderTrack(complaint);

    } catch (error) {
      console.error("Tracking error:", error);

      $("trackResult").textContent =
        "Could not load complaint. Please check your login and Firebase permissions.";
    }
  });
}

// AUTOMATIC TRACKING WHEN UNIQUE QR IS SCANNED

async function openComplaintFromQR() {
  const params = new URLSearchParams(location.search);

  const complaintId =
    params.get("track") ||
    sessionStorage.getItem("gramconnect_pending_track");

  if (!complaintId) return;

  $("trackId").value = complaintId;
  $("trackResult").textContent = "Loading your complaint...";

  try {
    const user = await getCurrentUser();

    if (!user || user.isAnonymous !== true) {
      $("trackResult").textContent =
        "Please register through Citizen Login to track your complaint.";
      return;
    }

    const doc = await db.collection("complaintId")
      .doc(complaintId)
      .get();

    if (!doc.exists) {
      $("trackResult").textContent = "Complaint not found.";
      return;
    }

    const complaint = doc.data();

    if (complaint.ownerUid !== user.uid) {
      $("trackResult").textContent =
        "This complaint does not belong to your account.";
      return;
    }

    renderTrack(complaint);

    sessionStorage.removeItem("gramconnect_pending_track");

    location.hash = "#track";

  } catch (error) {
    console.error("QR tracking error:", error);

    $("trackResult").textContent =
      "Could not load complaint. Please try again.";
  }
}

// PERSONAL COMPLAINT QR GENERATOR

const qrSection = $("qr");

if (qrSection && !$("personalQrBox")) {
  const box = document.createElement("div");

  box.id = "personalQrBox";

  box.style.cssText =
    "background:#eaf7ef;padding:15px;border-radius:10px;margin:15px 0;";

  box.innerHTML = `
    <h3>Generate QR for My Complaint</h3>

    <p>Enter your existing Complaint ID.</p>

    <input
      id="qrComplaintId"
      type="text"
      placeholder="Example: GC-2026-XXXXXXXX"
      style="width:100%;padding:12px;box-sizing:border-box;"
    >

    <button
      id="makeComplaintQr"
      type="button"
      style="margin-top:10px;"
    >
      Generate My QR Code
    </button>

    <div
      id="complaintQrOutput"
      style="text-align:center;margin-top:15px;"
    ></div>
  `;

  qrSection.prepend(box);
}

if ($("makeComplaintQr")) {
  $("makeComplaintQr").addEventListener("click", async () => {
    const id = $("qrComplaintId").value.trim().toUpperCase();
    const output = $("complaintQrOutput");

    if (!id) {
      output.textContent = "Please enter your Complaint ID.";
      return;
    }

    output.textContent = "Checking your complaint...";

    try {
      const user = await getCurrentUser();

      if (!user || user.isAnonymous !== true) {
        output.textContent =
          "Please log in through Citizen Login first.";
        return;
      }

      const doc = await db.collection("complaintId").doc(id).get();

      if (!doc.exists || doc.data().ownerUid !== user.uid) {
        output.textContent =
          "Complaint not found or it does not belong to your account.";
        return;
      }

      const qr = createComplaintQR(id);

      output.innerHTML = `
        <h3>Your Complaint QR Code</h3>

        <img
          src="${qr.image}"
          alt="Your complaint QR code"
          style="
            width:220px;
            max-width:100%;
            background:white;
            padding:8px;
            border-radius:8px;
          "
        >

        <p><b>${escapeHtml(id)}</b></p>

        <p>Keep this QR code safe.</p>

        <a
          href="${escapeHtml(qr.link)}"
          target="_blank"
          rel="noopener noreferrer"
        >
          Open tracking page
        </a>
      `;

    } catch (error) {
      console.error("Personal QR error:", error);

      output.textContent =
        "Could not generate QR. Please try again.";
    }
  });
}

// GENERAL QR CODE GENERATION

if ($("makeQr")) {
  $("makeQr").addEventListener("click", () => {
    const raw = $("siteUrl").value.trim();

    try {
      const u = new URL(raw);

      if (!["https:", "http:"].includes(u.protocol)) {
        throw Error();
      }

      u.searchParams.set("group", $("qrGroup").value);
      u.searchParams.set("category", $("qrCategory").value);
      u.searchParams.set("area", $("qrArea").value.trim());

      const link = u.toString();

      $("qrOutput").innerHTML = `
        <img
          alt="QR code for complaint form"
          src="https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(link)}"
        >

        <p>
          <b>QR destination:</b><br>
          ${escapeHtml(link)}
          <br>
          <small>Scan with a phone camera to open the complaint form.</small>
        </p>
      `;

    } catch (error) {
      $("qrOutput").textContent =
        "Enter a valid public website URL beginning with https://";
    }
  });
}

// GENERAL QR CODE PREFILL

function applyQrPrefill() {
  const p = new URLSearchParams(location.search);

  const g = p.get("group");
  const cat = p.get("category");
  const area = p.get("area");

  if (g && groups[g]) {
    $("issueGroup").value = g;
    fillCategories(g, "category", cat || "");
  }

  if (area) $("area").value = area;

  if (g || cat || area) {
    location.hash = "#submit";
  }
}

// LANGUAGE SWITCHING

if ($("languageBtn")) {
  $("languageBtn").addEventListener("click", () => {
    currentLang = currentLang === "en" ? "kn" : "en";

    document.querySelectorAll("[data-en]").forEach(el => {
      el.textContent = el.dataset[currentLang];
    });

    $("languageBtn").textContent =
      currentLang === "en" ? "ಕನ್ನಡ" : "English";
  });
}

// INITIALIZE WEBSITE

fillCategories("", "category");
fillCategories("", "qrCategory");

applyQrPrefill();
openComplaintFromQR();
