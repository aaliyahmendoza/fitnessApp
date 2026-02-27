const API_BASE = "/api";

function getToken() {
  return localStorage.getItem("access_token");
}

function setToken(token) {
  if (token) {
    localStorage.setItem("access_token", token);
  } else {
    localStorage.removeItem("access_token");
  }
}

async function api(path, options = {}) {
  const headers = options.headers || {};
  if (!(options.body instanceof FormData)) {
    headers["Content-Type"] = headers["Content-Type"] || "application/json";
  }
  const token = getToken();
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });
  if (!res.ok) {
    let msg = "Request failed";
    try {
      const data = await res.json();
      msg = data.detail || JSON.stringify(data);
    } catch (e) {
      msg = res.statusText;
    }
    throw new Error(msg);
  }
  const contentType = res.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    return res.json();
  }
  return res;
}

function requireAuth() {
  if (!getToken() && !window.location.pathname.startsWith("/login")) {
    window.location.href = "/login";
  }
}

function initAuthPage() {
  const loginForm = document.getElementById("login-form");
  const registerForm = document.getElementById("register-form");
  const message = document.getElementById("auth-message");

  if (!loginForm || !registerForm) return;

  loginForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    message.textContent = "";
    try {
      const email = document.getElementById("login-email").value;
      const password = document.getElementById("login-password").value;
      const resp = await api("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password, name: "n/a" }),
      });
      setToken(resp.access_token);
      window.location.href = "/";
    } catch (err) {
      message.textContent = err.message;
      message.classList.add("error");
    }
  });

  registerForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    message.textContent = "";
    try {
      const email = document.getElementById("register-email").value;
      const password = document.getElementById("register-password").value;
      const name = document.getElementById("register-name").value;
      const resp = await api("/auth/register", {
        method: "POST",
        body: JSON.stringify({ email, password, name }),
      });
      setToken(resp.access_token);
      window.location.href = "/onboarding";
    } catch (err) {
      message.textContent = err.message;
      message.classList.add("error");
    }
  });
}

function initLogout() {
  const btn = document.getElementById("logout-btn");
  if (!btn) return;
  btn.addEventListener("click", () => {
    setToken(null);
    window.location.href = "/login";
  });
}

function initOnboarding() {
  const form = document.getElementById("onboarding-form");
  if (!form) return;
  requireAuth();

  const macroSummary = document.getElementById("macro-summary");
  const splitSummary = document.getElementById("split-summary");
  const message = document.getElementById("onboarding-message");

  async function refreshMacros() {
    try {
      const macros = await api("/macros", { method: "GET" });
      macroSummary.classList.remove("hidden");
      macroSummary.innerHTML = `
        <div class="macro-grid">
          <div class="macro-pill">
            <span class="label">Calories</span>
            <span class="value">${macros.calories} kcal</span>
          </div>
          <div class="macro-pill">
            <span class="label">Protein</span>
            <span class="value">${macros.protein_g} g</span>
          </div>
          <div class="macro-pill">
            <span class="label">Carbs</span>
            <span class="value">${macros.carbs_g} g</span>
          </div>
          <div class="macro-pill">
            <span class="label">Fats</span>
            <span class="value">${macros.fats_g} g</span>
          </div>
        </div>
      `;
    } catch (e) {
      macroSummary.classList.add("hidden");
    }
  }

  async function seedStarterSplit(goal) {
    const exercises = await api("/exercises", { method: "GET" });
    const pick = (names) => exercises.filter((e) => names.includes(e.name));
    let planName = "Full Body Starter";
    let exerciseNames = ["Barbell Squat", "Bench Press", "Bent-Over Row"];
    if (goal === "bulk") {
      planName = "Upper / Lower (Gain)";
      exerciseNames = ["Bench Press", "Overhead Press", "Barbell Squat", "Deadlift"];
    } else if (goal === "cut") {
      planName = "Full Body (Cut)";
      exerciseNames = ["Barbell Squat", "Bench Press", "Bent-Over Row"];
    }
    const chosen = pick(exerciseNames);
    const splitPayload = {
      name: planName,
      exercises: chosen.map((ex, idx) => ({
        exercise_id: ex.id,
        order: idx,
      })),
    };
    await api("/splits", {
      method: "POST",
      body: JSON.stringify(splitPayload),
    });
    splitSummary.classList.remove("hidden");
    splitSummary.innerHTML = `
      <strong>${planName}</strong>
      <p class="muted small">Exercises: ${chosen.map((e) => e.name).join(", ")}</p>
    `;
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    message.textContent = "";
    const goal = form.goal.value;
    const profile = {
      height_cm: parseFloat(document.getElementById("height_cm").value),
      current_weight_kg: parseFloat(
        document.getElementById("current_weight_kg").value
      ),
      goal_weight_kg: parseFloat(
        document.getElementById("goal_weight_kg").value
      ),
      age: parseInt(document.getElementById("age").value, 10),
      sex: document.getElementById("sex").value,
      activity_level: document.getElementById("activity_level").value,
      goal,
    };
    try {
      await api("/profile", {
        method: "PUT",
        body: JSON.stringify(profile),
      });
      const now = new Date().toISOString();
      await api("/weight", {
        method: "POST",
        body: JSON.stringify({
          weight_kg: profile.current_weight_kg,
          date: now,
        }),
      });
      await refreshMacros();
      await seedStarterSplit(goal);
      message.textContent = "Plan saved. You can refine everything from the dashboard.";
      setTimeout(() => {
        window.location.href = "/";
      }, 1200);
    } catch (err) {
      message.textContent = err.message;
      message.classList.add("error");
    }
  });
}

function initDashboard() {
  const dashboard = document.querySelector(".dashboard");
  if (!dashboard) return;
  requireAuth();

  const splitSelect = document.getElementById("split-select");
  const startSessionBtn = document.getElementById("start-session-btn");
  const sessionExercises = document.getElementById("session-exercises");
  const strengthExerciseSelect = document.getElementById(
    "strength-exercise-select"
  );
  const logWeightOpen = document.getElementById("log-weight-open");
  const exportBtn = document.getElementById("export-btn");
  const photoForm = document.getElementById("photo-form");
  const photoFile = document.getElementById("photo-file");
  const photoGallery = document.getElementById("photo-gallery");

  let weightChart, strengthChart;
  let timerInterval = null;
  let timerRemaining = 0;

  async function loadSplits() {
    const [splits, exercises] = await Promise.all([
      api("/splits", { method: "GET" }),
      api("/exercises", { method: "GET" }),
    ]);
    const byId = Object.fromEntries(exercises.map((e) => [e.id, e]));

    splitSelect.innerHTML = "";
    splits.forEach((s) => {
      const opt = document.createElement("option");
      opt.value = s.id;
      opt.textContent = s.name;
      splitSelect.appendChild(opt);
    });

    const splitsList = document.getElementById("splits-list");
    splitsList.innerHTML = "";
    splits.forEach((s) => {
      const card = document.createElement("div");
      card.className = "split-card";
      card.dataset.id = s.id;
      card.innerHTML = `
        <div class="split-header">
          <strong>${s.name}</strong>
          <button class="ghost-btn small edit-split-btn">Reorder</button>
        </div>
        <div class="split-exercises">
          ${s.exercises
            .sort((a, b) => a.order - b.order)
            .map(
              (e) =>
                `<span class="exercise-chip">${
                  byId[e.exercise_id]?.name || "Unknown"
                }</span>`
            )
            .join("")}
        </div>
      `;
      splitsList.appendChild(card);
    });

    strengthExerciseSelect.innerHTML = "";
    exercises.forEach((e) => {
      const opt = document.createElement("option");
      opt.value = e.id;
      opt.textContent = e.name;
      strengthExerciseSelect.appendChild(opt);
    });
  }

  async function loadWeightAndMacros() {
    try {
      const [weights, macros] = await Promise.all([
        api("/weight", { method: "GET" }),
        api("/macros", { method: "GET" }),
      ]);
      const ctx = document.getElementById("weight-chart").getContext("2d");
      const labels = weights.map((w) =>
        new Date(w.date).toLocaleDateString()
      );
      const data = weights.map((w) => w.weight_kg);
      if (weightChart) weightChart.destroy();
      weightChart = new Chart(ctx, {
        type: "line",
        data: {
          labels,
          datasets: [
            {
              label: "Body Weight (kg)",
              data,
              borderColor: "#38bdf8",
              backgroundColor: "rgba(56,189,248,0.15)",
              tension: 0.3,
              fill: true,
              pointRadius: 3,
            },
          ],
        },
        options: {
          plugins: { legend: { display: false } },
          scales: {
            x: { ticks: { color: "#9ca3af" } },
            y: { ticks: { color: "#9ca3af" } },
          },
        },
      });

      const macroCards = document.getElementById("macro-cards");
      macroCards.innerHTML = `
        <div class="macro-pill">
          <span class="label">Calories</span>
          <span class="value">${macros.calories} kcal</span>
        </div>
        <div class="macro-pill">
          <span class="label">Protein</span>
          <span class="value">${macros.protein_g} g</span>
        </div>
        <div class="macro-pill">
          <span class="label">Carbs</span>
          <span class="value">${macros.carbs_g} g</span>
        </div>
        <div class="macro-pill">
          <span class="label">Fats</span>
          <span class="value">${macros.fats_g} g</span>
        </div>
      `;
    } catch (e) {
      console.warn("No weight/macros yet", e.message);
    }
  }

  async function loadStrengthChart() {
    const exerciseId = strengthExerciseSelect.value;
    if (!exerciseId) return;
    const data = await api(`/analytics/strength?exercise_id=${exerciseId}`, {
      method: "GET",
    });
    const ctx = document.getElementById("strength-chart").getContext("2d");
    const labels = data.map((p) => new Date(p.date).toLocaleDateString());
    const volumes = data.map((p) => p.top_set_volume);
    if (strengthChart) strengthChart.destroy();
    strengthChart = new Chart(ctx, {
      type: "line",
      data: {
        labels,
        datasets: [
          {
            label: "Top Set Volume (kg x reps)",
            data: volumes,
            borderColor: "#22c55e",
            backgroundColor: "rgba(34,197,94,0.15)",
            tension: 0.3,
            fill: true,
            pointRadius: 3,
          },
        ],
      },
      options: {
        plugins: { legend: { display: false } },
        scales: {
          x: { ticks: { color: "#9ca3af" } },
          y: { ticks: { color: "#9ca3af" } },
        },
      },
    });
  }

  function openModal(title, innerHTML) {
    const backdrop = document.getElementById("modal-backdrop");
    const modalTitle = document.getElementById("modal-title");
    const modalBody = document.getElementById("modal-body");
    modalTitle.textContent = title;
    modalBody.innerHTML = innerHTML;
    backdrop.classList.remove("hidden");
  }

  function closeModal() {
    const backdrop = document.getElementById("modal-backdrop");
    backdrop.classList.add("hidden");
  }

  document
    .getElementById("modal-close")
    .addEventListener("click", closeModal);
  document
    .getElementById("modal-backdrop")
    .addEventListener("click", (e) => {
      if (e.target.id === "modal-backdrop") closeModal();
    });

  logWeightOpen.addEventListener("click", () => {
    openModal(
      "Log Weight",
      `
      <form id="log-weight-form" class="auth-form">
        <label>Weight (kg)
          <input type="number" id="modal-weight" required />
        </label>
        <button type="submit" class="primary-btn full-width">Save</button>
      </form>
    `
    );
    document
      .getElementById("log-weight-form")
      .addEventListener("submit", async (e) => {
        e.preventDefault();
        const weight = parseFloat(
          document.getElementById("modal-weight").value
        );
        await api("/weight", {
          method: "POST",
          body: JSON.stringify({ weight_kg: weight, date: new Date().toISOString() }),
        });
        await loadWeightAndMacros();
        closeModal();
      });
  });

  document.getElementById("new-split-btn").addEventListener("click", () => {
    openModal(
      "New Split",
      `
      <form id="new-split-form" class="auth-form">
        <label>Split name
          <input type="text" id="split-name" required />
        </label>
        <p class="muted small">We’ll start with the global exercise library; you can reorder later.</p>
        <button type="submit" class="primary-btn full-width">Create</button>
      </form>
    `
    );
    document
      .getElementById("new-split-form")
      .addEventListener("submit", async (e) => {
        e.preventDefault();
        const name = document.getElementById("split-name").value;
        const exercises = await api("/exercises", { method: "GET" });
        const payload = {
          name,
          exercises: exercises.map((e, idx) => ({
            exercise_id: e.id,
            order: idx,
          })),
        };
        await api("/splits", {
          method: "POST",
          body: JSON.stringify(payload),
        });
        await loadSplits();
        closeModal();
      });
  });

  document
    .getElementById("splits-list")
    .addEventListener("click", async (e) => {
      if (!e.target.classList.contains("edit-split-btn")) return;
      const splitCard = e.target.closest(".split-card");
      const splitId = splitCard.dataset.id;
      const splits = await api("/splits", { method: "GET" });
      const target = splits.find((s) => s.id === splitId);
      if (!target) return;
      const exercises = await api("/exercises", { method: "GET" });
      const byId = Object.fromEntries(exercises.map((ex) => [ex.id, ex]));
      openModal(
        "Reorder Exercises",
        `
        <div id="reorder-list">
          ${target.exercises
            .sort((a, b) => a.order - b.order)
            .map(
              (e) => `
            <div class="exercise-row" draggable="true" data-id="${e.exercise_id}">
              <span class="drag-handle">⠿</span>
              <div>
                <div>${byId[e.exercise_id]?.name || "Unknown"}</div>
                <small>${byId[e.exercise_id]?.muscle_group || ""}</small>
              </div>
            </div>
          `
            )
            .join("")}
        </div>
        <button id="save-order-btn" class="primary-btn full-width" style="margin-top:10px;">Save Order</button>
      `
      );
      const list = document.getElementById("reorder-list");
      let dragEl = null;
      list.addEventListener("dragstart", (ev) => {
        dragEl = ev.target.closest(".exercise-row");
      });
      list.addEventListener("dragover", (ev) => {
        ev.preventDefault();
        const row = ev.target.closest(".exercise-row");
        if (row && row !== dragEl) {
          const rect = row.getBoundingClientRect();
          const next = ev.clientY - rect.top > rect.height / 2;
          row.parentNode.insertBefore(dragEl, next ? row.nextSibling : row);
        }
      });
      document
        .getElementById("save-order-btn")
        .addEventListener("click", async () => {
          const ordered = Array.from(
            document.querySelectorAll("#reorder-list .exercise-row")
          ).map((row, idx) => ({
            exercise_id: row.dataset.id,
            order: idx,
          }));
          await api(`/splits/${splitId}/order`, {
            method: "PUT",
            body: JSON.stringify({ name: target.name, exercises: ordered }),
          });
          await loadSplits();
          closeModal();
        });
    });

  startSessionBtn.addEventListener("click", async () => {
    const splitId = splitSelect.value;
    if (!splitId) return;
    const [splits, exercises] = await Promise.all([
      api("/splits", { method: "GET" }),
      api("/exercises", { method: "GET" }),
    ]);
    const split = splits.find((s) => s.id === splitId);
    const byId = Object.fromEntries(exercises.map((e) => [e.id, e]));
    sessionExercises.innerHTML = "";

    for (const ex of split.exercises.sort((a, b) => a.order - b.order)) {
      const info = byId[ex.exercise_id];
      const row = document.createElement("div");
      row.className = "exercise-row";
      row.innerHTML = `
        <div style="flex:1;">
          <div>${info?.name || "Unknown"}</div>
          <small id="last-${ex.exercise_id}">Last: —</small>
        </div>
        <input type="number" placeholder="kg" data-type="weight" data-id="${
          ex.exercise_id
        }" />
        <input type="number" placeholder="reps" data-type="reps" data-id="${
          ex.exercise_id
        }" />
        <button class="primary-btn small set-complete-btn" data-id="${
          ex.exercise_id
        }">✔</button>
      `;
      sessionExercises.appendChild(row);
      api(`/last-lift/${ex.exercise_id}`, { method: "GET" })
        .then((resp) => {
          if (resp.last_set) {
            const el = document.getElementById(`last-${ex.exercise_id}`);
            el.textContent = `Last: ${resp.last_set.weight_kg} kg x ${resp.last_set.reps}`;
          }
        })
        .catch(() => {});
    }

    sessionExercises.addEventListener("click", async (e) => {
      if (!e.target.classList.contains("set-complete-btn")) return;
      const exId = e.target.dataset.id;
      const weightInput = sessionExercises.querySelector(
        `input[data-type="weight"][data-id="${exId}"]`
      );
      const repsInput = sessionExercises.querySelector(
        `input[data-type="reps"][data-id="${exId}"]`
      );
      const weight = parseFloat(weightInput.value);
      const reps = parseInt(repsInput.value || "0", 10);
      if (!weight || !reps) return;
      await api("/sessions", {
        method: "POST",
        body: JSON.stringify({
          split_id: splitId,
          date: new Date().toISOString(),
          sets: [{ exercise_id: exId, weight_kg: weight, reps }],
        }),
      });
      api(`/last-lift/${exId}`, { method: "GET" }).then((resp) => {
        if (resp.last_set) {
          const el = document.getElementById(`last-${exId}`);
          el.textContent = `Last: ${resp.last_set.weight_kg} kg x ${resp.last_set.reps}`;
        }
      });
      startTimer(90);
      await loadStrengthChart();
    });
  });

  function startTimer(seconds) {
    timerRemaining = seconds;
    const display = document.getElementById("timer-display");
    if (timerInterval) clearInterval(timerInterval);
    const update = () => {
      const m = String(Math.floor(timerRemaining / 60)).padStart(2, "0");
      const s = String(timerRemaining % 60).padStart(2, "0");
      display.textContent = `${m}:${s}`;
      if (timerRemaining <= 0) {
        clearInterval(timerInterval);
      }
      timerRemaining -= 1;
    };
    update();
    timerInterval = setInterval(update, 1000);
  }

  document.querySelectorAll(".timer-controls .chip-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const secs = parseInt(btn.dataset.seconds, 10);
      startTimer(secs);
    });
  });

  document.getElementById("stop-timer-btn").addEventListener("click", () => {
    if (timerInterval) clearInterval(timerInterval);
    document.getElementById("timer-display").textContent = "00:00";
  });

  exportBtn.addEventListener("click", async () => {
    const res = await api("/export/workouts", { method: "GET" });
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "workouts.csv";
    a.click();
    window.URL.revokeObjectURL(url);
  });

  if (photoForm) {
    photoForm.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!photoFile.files[0]) return;
      const formData = new FormData();
      formData.append("file", photoFile.files[0]);
      await api("/photos", {
        method: "POST",
        body: formData,
        headers: {},
      });
      await loadPhotos();
      photoFile.value = "";
    });
  }

  async function loadPhotos() {
    const photos = await api("/photos", { method: "GET" });
    photoGallery.innerHTML = "";
    photos.forEach((p) => {
      const img = document.createElement("img");
      img.src = p.url;
      img.alt = p.date;
      photoGallery.appendChild(img);
    });
  }

  strengthExerciseSelect.addEventListener("change", loadStrengthChart);

  (async function init() {
    await loadSplits();
    await loadWeightAndMacros();
    await loadStrengthChart();
    await loadPhotos();
  })();
}

document.addEventListener("DOMContentLoaded", () => {
  initLogout();
  initAuthPage();
  initOnboarding();
  initDashboard();
});

