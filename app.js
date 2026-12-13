"use strict";
const CFG = window.AI_OFFICE_CONFIG || {};
const NAMES = { web: "나", muse: "뮤즈", gpt: "지피티", pickle: "피클" };
let mode = "meeting";
let turns = 6;

const $ = (id) => document.getElementById(id);
const token = () => sessionStorage.getItem("ai-office-token");

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[c]));
}

async function api(path, options = {}) {
  const res = await fetch(CFG.relayUrl + path, {
    ...options,
    headers: { "Content-Type": "application/json",
               "Authorization": "Bearer " + token(),
               ...(options.headers || {}) }
  });
  if (res.status === 401) { logout(); throw new Error("unauthorized"); }
  if (!res.ok) throw new Error("요청 실패: " + res.status);
  return res.json();
}

function logout() {
  sessionStorage.removeItem("ai-office-token");
  $("app-view").hidden = true;
  $("logout").hidden = true;
  $("login-view").hidden = false;
}

async function onGoogleCredential(response) {
  try {
    const res = await fetch(CFG.relayUrl + "/api/auth/google", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ credential: response.credential })
    });
    if (!res.ok) throw new Error("허용되지 않은 계정입니다.");
    const data = await res.json();
    sessionStorage.setItem("ai-office-token", data.token);
    showApp();
  } catch (e) {
    $("login-error").textContent = e.message;
  }
}

function showApp() {
  $("login-view").hidden = true;
  $("app-view").hidden = false;
  $("logout").hidden = false;
  refreshFeed();
}

function bubble(item) {
  const div = document.createElement("div");
  if (item.source === "web") {
    div.className = "bubble web";
    div.innerHTML = `<span class="who">나</span>${esc(item.message)}`;
    return div;
  }
  const blocked = item.reply && item.reply.startsWith("예산 차단");
  div.className = "bubble " + item.source +
    (item.status === "pending" ? " pending" : "") +
    (blocked ? " blocked" : "");
  const badge = item.max_turns > 1
    ? ` · 회의 ${item.turn_index}/${item.max_turns}` : "";
  const body = item.status === "pending"
    ? `${NAMES[item.source]} 차례 대기 중…`
    : esc(item.reply || "");
  div.innerHTML = `<span class="who">${NAMES[item.source]}${badge}</span>${body}`;
  return div;
}

async function refreshFeed() {
  if (!token()) return;
  try {
    const data = await api("/api/agent-chat/feed");
    const feed = $("feed");
    feed.innerHTML = "";
    data.items.forEach((item) => feed.appendChild(bubble(item)));
    feed.lastElementChild?.scrollIntoView({ block: "end" });
    const b = data.gpt_budget;
    $("budget").textContent =
      `지피티 이번 달 $${b.spent_usd.toFixed(3)} / $${b.cap_usd}`;
  } catch (e) { /* 다음 폴링에서 재시도 */ }
}

async function sendMessage(message, sendMode, target) {
  await api("/api/muse-chat/send", {
    method: "POST",
    body: JSON.stringify({ message, mode: sendMode, target,
                           meeting_turns: turns })
  });
  refreshFeed();
}

$("send").onclick = async () => {
  const msg = $("message").value.trim();
  if (!msg) return;
  $("message").value = "";
  await sendMessage(msg, mode, $("single-target").value);
};
$("direct-send").onclick = async () => {
  const msg = $("direct-message").value.trim();
  if (!msg) return;
  $("direct-message").value = "";
  $("direct-status").textContent = "지시를 보냈습니다. 답변을 기다리는 중…";
  await sendMessage(msg, "single", $("direct-target").value);
};
$("logout").onclick = logout;

function setMode(next) {
  mode = next;
  $("mode-meeting").classList.toggle("active", mode === "meeting");
  $("mode-single").classList.toggle("active", mode === "single");
  $("turn-pills").hidden = mode !== "meeting";
  $("single-target").hidden = mode !== "single";
}
$("mode-meeting").onclick = () => setMode("meeting");
$("mode-single").onclick = () => setMode("single");
document.querySelectorAll(".turn").forEach((btn) => {
  btn.onclick = () => {
    turns = Number(btn.dataset.turns);
    document.querySelectorAll(".turn").forEach((b) =>
      b.classList.toggle("active", b === btn));
  };
});

function setTab(chat) {
  $("panel-chat").hidden = !chat;
  $("panel-direct").hidden = chat;
  $("tab-chat").classList.toggle("active", chat);
  $("tab-direct").classList.toggle("active", !chat);
}
$("tab-chat").onclick = () => setTab(true);
$("tab-direct").onclick = () => setTab(false);

window.addEventListener("load", () => {
  if (token()) { showApp(); }
  const initGoogle = () => {
    if (!window.google) { setTimeout(initGoogle, 300); return; }
    google.accounts.id.initialize({
      client_id: CFG.googleClientId, callback: onGoogleCredential });
    google.accounts.id.renderButton($("google-btn"),
      { theme: "outline", size: "large" });
  };
  initGoogle();
  setInterval(refreshFeed, 6000);
});
