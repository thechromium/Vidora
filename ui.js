import { getCurrentUser, logoutUser, getSubscriptions, getChannel } from "./storage.js";

export function esc(str) {
  const div = document.createElement("div");
  div.textContent = str ?? "";
  return div.innerHTML;
}

// Build clean /user/username links that work both locally and on GitHub Pages
export function getBasePath() {
  const path = window.location.pathname;
  const userIdx = path.indexOf("/user/");
  if (userIdx !== -1) {
    return path.slice(0, userIdx + 1);
  }
  return path.slice(0, path.lastIndexOf("/") + 1);
}

export function channelHref(username) {
  return `${getBasePath()}user/${encodeURIComponent(username)}`;
}

export function pageHref(file) {
  return `${getBasePath()}${file}`;
}

export function initLayout(activeNav = "home") {
  const base = getBasePath();
  const user = getCurrentUser();
  const subs = getSubscriptions();

  const header = document.createElement("header");
  header.className = "yt-header";
  header.innerHTML = `
    <div class="yt-header-left">
      <button id="guide-toggle" class="guide-btn" title="Guide">&#9776;</button>
      <a href="${base}index.html" class="vidora-logo-link">
        <img src="${base}vidora.png" alt="Vidora" class="vidora-logo">
      </a>
    </div>

    <form id="global-search-form" class="yt-search-form">
      <input type="text" id="global-search-input" placeholder="Search" autocomplete="off">
      <button type="submit" class="yt-search-btn" title="Search">&#128269;</button>
    </form>

    <div class="yt-header-right">
      <a href="${base}editor.html" class="yt-btn yt-btn-default">Video Editor</a>
      <a href="${base}upload.html" class="yt-btn yt-btn-default">Upload</a>
      ${
        user
          ? `<a href="${channelHref(user.username)}" class="user-chip">${esc(user.displayName)}</a>
             <button id="header-logout" class="yt-btn yt-btn-subtle">Sign out</button>`
          : `<a href="${base}login.html" class="yt-btn yt-btn-blue">Sign in</a>`
      }
    </div>
  `;

  const subLinks = subs
    .map((u) => {
      const ch = getChannel(u);
      const label = ch ? ch.displayName : u;
      return `<a href="${channelHref(u)}" class="guide-item">${esc(label)}</a>`;
    })
    .join("");

  const guide = document.createElement("aside");
  guide.id = "yt-guide";
  guide.className = "yt-guide";
  guide.innerHTML = `
    <div class="guide-section">
      <a href="${base}index.html" class="guide-item ${activeNav === "home" ? "active" : ""}">What to Watch</a>
      ${
        user
          ? `<a href="${channelHref(user.username)}" class="guide-item ${activeNav === "channel" ? "active" : ""}">My Channel</a>`
          : ""
      }
      <a href="${base}index.html?feed=subs" class="guide-item ${activeNav === "subs" ? "active" : ""}">Subscriptions</a>
      <a href="${base}editor.html" class="guide-item ${activeNav === "editor" ? "active" : ""}">Video Editor</a>
    </div>
    <div class="guide-section">
      <div class="guide-heading">SUBSCRIPTIONS</div>
      ${subLinks || `<div class="guide-empty">No subscriptions yet</div>`}
    </div>
  `;

  document.body.prepend(guide);
  document.body.prepend(header);

  document.getElementById("guide-toggle").addEventListener("click", () => {
    document.body.classList.toggle("guide-collapsed");
  });

  const logoutBtn = document.getElementById("header-logout");
  if (logoutBtn) {
    logoutBtn.addEventListener("click", () => {
      logoutUser();
      window.location.href = `${base}index.html`;
    });
  }

  const searchForm = document.getElementById("global-search-form");
  const searchInput = document.getElementById("global-search-input");
  const params = new URLSearchParams(window.location.search);
  if (params.get("q")) {
    searchInput.value = params.get("q");
  }

  searchForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const q = searchInput.value.trim();
    window.location.href = `${base}index.html${q ? "?q=" + encodeURIComponent(q) : ""}`;
  });
}
