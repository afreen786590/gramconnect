const STORAGE_KEY = "gramconnect_demo_complaints_v1";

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
let officerActive = false;

// FIREBASE CONNECTION
// db and auth are initialized in index.html.

function escapeHtml(s = "") {
  return String(s).replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function makeId() {
  const token = crypto.randomUUID().slice(0, 8).toUpperCase();
  return "GC-" + new Date().getFullYear() + "-" + token;
}

function statusClass(s = "") {
  return String(s).replace(/\s+/g, "-");
}

// CATEGORY DROPDOWN

function fillCategories(group, selectId = "category", selected = "") {
  const sel = $(selectId);
  if (!sel) return;

  sel.innerHTML =
    '<option value="">Select category</option>' +
    (groups[group] || []).map(c =>
      `<option value="${escapeHtml(c)}" ${c === selected ? "selected" : ""}>${escapeHtml(c)}</option>`
    ).join("");
}

$("issueGroup").addEventListener("change", function () {
  fillCategories(this.value, "category");
});

$("qrGroup").addEventListener("change", function () {
  fillCategories(this.value, "qrCategory");
});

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

$("solutionPhoto").addEventListener("change", async e => {
  solutionPhotoData = "";
  showPreviews("solutionPreview", []);

  if (e.target.files[0]) {
    try {
      solutionPhotoData = await readImage(e.target.files[0]);
      showPreviews("solutionPreview", [solutionPhotoData]);
    } catch (err) {
      e.target.value = "";
      alert(err.message);
    }
  }
});

// VOICE RECORDING

$("startRecord").addEventListener("click", async () => {
  let stream;

  try {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw Error("Microphone is unavailable. Open the website using HTTPS or localhost.");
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
    if (stream) stream.getTracks().forEach(track => track.stop());

    alert("Recording error: " + err.message);
    console.error(err);
  }
});

$("stopRecord").addEventListener("click", () => {
  if (mediaRecorder?.state === "recording") {
    mediaRecorder.stop();
    $("startRecord").disabled = false;
    $("stopRecord").disabled = true;
  }
});

$("deleteAudio").addEventListener("click", () => {
  audioData = "";
  $("audioPreview").removeAttribute("src");
  $("audioPreview").hidden = true;
  $("deleteAudio").hidden = true;
  $("recordStatus").textContent = "No recording";
});

// SUBMIT COMPLAINT ONLINE

$("complaintForm").addEventListener("submit", async e => {
  e.preventDefault();

  if (mediaRecorder?.state === "recording") {
    alert("Stop the voice recording before submitting.");
    return;
  }

  const item = {
    id: makeId(),
    name: $("reporterName").value.trim(),
    reporterType: $("reporterType").value,
    group: $("issueGroup").value,
    category: $("category").value,
    area: $("area").value.trim(),
    place: $("place").value.trim(),
    description: $("description").value.trim(),

    // Media storage will be connected separately.
    photos: [],
    audio: "",
    solutionPhoto: "",

    status: "Submitted",
    department: "",
    remarks: "",
    createdAt: new Date().toISOString(),

    history: [{
      status: "Submitted",
      note: "Complaint received.",
      at: new Date().toISOString()
    }],

    feedback: ""
  };

  $("submitMessage").textContent = "Submitting complaint...";

  try {
    const ref = db.collection("complaintId").doc(item.id);

console.log("Submitting complaint ID:", item.id);
console.log("Firebase project:", firebase.app().options.projectId);

await ref.set(item);

const savedDoc = await ref.get();

if (!savedDoc.exists) {
  throw new Error("Complaint was not found after saving.");
}

console.log("Verified saved complaint:", savedDoc.id);

    $("submitMessage").innerHTML =
      `Complaint submitted successfully! Your complaint ID is
      <strong>${escapeHtml(item.id)}</strong>. Save this ID to track your complaint.`;

    $("trackId").value = item.id;

    $("complaintForm").reset();
    photoData = [];
    audioData = "";
    solutionPhotoData = "";

    showPreviews("photoPreview", []);
    $("audioPreview").hidden = true;
    $("deleteAudio").hidden = true;
    $("recordStatus").textContent = "No recording";

    fillCategories("", "category");

    renderTrack(item);

  } catch (error) {
    console.error("Complaint submission error:", error);
    $("submitMessage").textContent =
      "Online submission failed. Please check your internet connection and Firebase rules.";
  }
});

// TRACK COMPLAINT FROM FIRESTORE

async function renderTrack(c) {
  if (!c) {
    $("trackResult").innerHTML = "";
    return;
  }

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

      <div class="timeline">
        <strong>Progress history</strong>
        ${(c.history || []).map(h => `
          <div class="timeline-item">
            <b>${escapeHtml(h.status)}</b> —
            ${escapeHtml(h.note)}
            <br>
            <small>${h.at ? new Date(h.at).toLocaleString() : ""}</small>
          </div>
        `).join("")}
      </div>
    </article>
  `;
}

$("trackForm").addEventListener("submit", async e => {
  e.preventDefault();

  const id = $("trackId").value.trim();

  if (!id) return;

  $("trackResult").textContent = "Checking complaint...";

  try {
    const doc = await db.collection("complaintId").doc(id).get();

    if (!doc.exists) {
      $("trackResult").innerHTML =
        '<p class="form-message">No complaint found. Check the ID and try again.</p>';
      return;
    }

    renderTrack(doc.data());

  } catch (error) {
    console.error(error);
    $("trackResult").textContent =
      "Could not load complaint. Please check your internet connection.";
  }
});

// OFFICER LOGIN

$("officerLoginForm").addEventListener("submit", async e => {
  e.preventDefault();

  const email = $("loginEmail").value.trim();
  const password = $("loginPassword").value;

  $("loginMessage").textContent = "Checking login...";

  try {
    const result = await auth.signInWithEmailAndPassword(email, password);

    const officerDoc = await db.collection("officers")
      .doc(result.user.uid)
      .get();

    if (!officerDoc.exists ||
        officerDoc.data().active !== true ||
        officerDoc.data().role !== "demo_officer") {

      await auth.signOut();
      $("loginMessage").textContent =
        "This account is not authorised as a demo officer.";
      return;
    }

    $("loginMessage").textContent = "Login successful.";

  } catch (error) {
    console.error("Officer login error:", error);
    $("loginMessage").textContent =
      "Login failed. Check your email and password.";
  }
});

// LOGOUT

$("officerLogout").addEventListener("click", async () => {
  try {
    await auth.signOut();
    $("officerMessage").textContent = "";
  } catch (error) {
    console.error(error);
    alert("Logout failed. Please try again.");
  }
});

// LOAD SHARED COMPLAINTS FOR AUTHORISED OFFICER


async function renderOfficerList() {
  if (!officerActive) return;

  $("officerList").innerHTML = "<p>Loading complaints...</p>";

  try {
    const snapshot = await db.collection("complaintId")
      .orderBy("createdAt", "desc")
      .get();

    const complaints = snapshot.docs.map(doc => ({
      ...doc.data(),
      firestoreId: doc.id
    }));

    $("officerList").innerHTML = complaints.length
      ? complaints.map(c => `
        <article class="complaint-card">
          <div>
            <strong>${escapeHtml(c.id || c.firestoreId)} • ${escapeHtml(c.category)}</strong>
            <p>${escapeHtml(c.area || "")} —
            ${escapeHtml((c.description || "").slice(0, 110))}</p>
            <span class="status ${statusClass(c.status)}">
              ${escapeHtml(c.status)}
            </span>
          </div>

          <button class="btn btn-secondary"
            onclick="selectOfficer('${escapeHtml(c.firestoreId)}')">
            Review / update
          </button>
        </article>
      `).join("")
      : '<p class="muted">No complaints submitted yet.</p>';

  } catch (error) {
    console.error("Officer complaint loading error:", error);
    $("officerList").innerHTML =
      '<p class="form-message">Unable to load complaints. Check officer permissions.</p>';
  }
}


// SELECT COMPLAINT FOR REVIEW


window.selectOfficer = async id => {
  try {
    const doc = await db.collection("complaintId").doc(id).get();

    if (!doc.exists) {
      $("officerMessage").textContent = "Complaint not found.";
      return;
    }

    const c = doc.data();

    $("officerComplaintId").value = doc.id;
    $("officerStatus").value =
      c.status === "Submitted" ? "Under Review" : c.status;

    $("department").value = c.department || "";
    $("officerRemarks").value = c.remarks || "";

    solutionPhotoData = "";
    showPreviews("solutionPreview", []);

    $("officerMessage").textContent = "";
    location.hash = "#officer";

  } catch (error) {
    console.error("Officer selection error:", error);
    $("officerMessage").textContent =
      "Could not open this complaint.";
  }
};


// SAVE OFFICER UPDATE TO FIRESTORE

$("officerForm").addEventListener("submit", async e => {
  e.preventDefault();

  if (!officerActive) {
    $("officerMessage").textContent = "Please log in as an officer.";
    return;
  }

  const id = $("officerComplaintId").value.trim();

  if (!id) {
    $("officerMessage").textContent = "Select a complaint first.";
    return;
  }

  $("officerMessage").textContent = "Saving update...";

  try {
    const ref = db.collection("complaintId").doc(id);
    const doc = await ref.get();

    if (!doc.exists) {
      $("officerMessage").textContent =
  "Complaint not found. ID used: " + id;
      return;
    }

    const c = doc.data();

    const newStatus = $("officerStatus").value;
    const department = $("department").value.trim();
    const remarks = $("officerRemarks").value.trim();

    const history = Array.isArray(c.history) ? c.history : [];

    history.push({
      status: newStatus,
      note: remarks || "Officer updated the complaint.",
      at: new Date().toISOString()
    });

    await ref.update({
      status: newStatus,
      department: department,
      remarks: remarks,
      history: history
    });

    $("officerMessage").textContent =
      "Update saved online successfully.";

    await renderOfficerList();

  } catch (error) {
    console.error("Officer update error:", error);
    $("officerMessage").textContent =
      "Could not save update. Please check Firebase permissions.";
  }
});

// CHECK LOGIN AND OFFICER ACCESS

auth.onAuthStateChanged(async user => {
  officerActive = false;

  if (!user) {
    $("officerLogin").hidden = false;
    $("officerList").hidden = true;
    $("officerEditor").hidden = true;
    return;
  }

  try {
    const doc = await db.collection("officers")
      .doc(user.uid)
      .get();

    const data = doc.exists ? doc.data() : {};

    if (data.active === true && data.role === "demo_officer") {
      officerActive = true;

      $("officerLogin").hidden = true;
      $("officerList").hidden = false;
      $("officerEditor").hidden = false;

      await renderOfficerList();

    } else {
      await auth.signOut();
      $("officerLogin").hidden = false;
      $("officerList").hidden = true;
      $("officerEditor").hidden = true;
    }

  } catch (error) {
    console.error("Officer verification error:", error);
    $("officerLogin").hidden = false;
    $("officerList").hidden = true;
    $("officerEditor").hidden = true;
    $("loginMessage").textContent =
      "Could not verify officer access.";
  }
});

// QR CODE GENERATION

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
        <small>Scan with a phone camera to open the prefilled complaint form.</small>
      </p>
    `;

  } catch (error) {
    $("qrOutput").textContent =
      "Enter a valid public website URL beginning with https://";
  }
});

// QR CODE PREFILL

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

$("languageBtn").addEventListener("click", () => {
  currentLang = currentLang === "en" ? "kn" : "en";

  document.querySelectorAll("[data-en]").forEach(el => {
    el.textContent = el.dataset[currentLang];
  });

  $("languageBtn").textContent =
    currentLang === "en" ? "ಕನ್ನಡ" : "English";
});

// INITIALIZE WEBSITE

fillCategories("", "category");
fillCategories("", "qrCategory");

applyQrPrefill();
