import { starterChannels } from "./channels.js";
import { starterVideos } from "./videos.js";

const DB_NAME = "vidora_db";
const DB_VERSION = 1;
const STORE_VIDEOS = "uploaded_videos";

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_VIDEOS)) {
        db.createObjectStore(STORE_VIDEOS, { keyPath: "id" });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function getLocal(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function setLocal(key, val) {
  localStorage.setItem(key, JSON.stringify(val));
}

// --- User Accounts ---
export function getCurrentUser() {
  return getLocal("vidora_current_user", null);
}

export function logoutUser() {
  localStorage.removeItem("vidora_current_user");
}

export function cleanUsername(raw) {
  return raw.toLowerCase().replace(/^@+/, "").replace(/[^a-z0-9_]/g, "");
}

export function getAllChannels() {
  const localUsers = getLocal("vidora_users", {});
  return { ...starterChannels, ...localUsers };
}

export function getChannel(username) {
  const clean = cleanUsername(username || "");
  const all = getAllChannels();
  return all[clean] || null;
}

export function registerUser(rawUsername, displayName, bio, bannerColor = "#167ac6") {
  const username = cleanUsername(rawUsername);
  const reserved = ["admin", "user", "login", "upload", "watch", "editor", "index"];
  if (!username || username.length < 3 || reserved.includes(username)) {
    throw new Error("Choose a valid username (3+ letters/numbers, not a reserved word).");
  }

  const all = getAllChannels();
  if (all[username]) {
    throw new Error("That username is already taken.");
  }

  const localUsers = getLocal("vidora_users", {});
  const newUser = {
    username,
    displayName: displayName.trim() || username,
    bio: bio.trim() || "New Vidora creator.",
    bannerColor,
    avatarText: (displayName.trim() || username)[0].toUpperCase(),
    joined: new Date().toISOString().slice(0, 10),
    baseSubs: 0
  };

  localUsers[username] = newUser;
  setLocal("vidora_users", localUsers);
  setLocal("vidora_current_user", newUser);
  return newUser;
}

export function loginUser(rawUsername) {
  const username = cleanUsername(rawUsername);
  const channel = getChannel(username);
  if (!channel) {
    throw new Error("No account found with that username.");
  }
  setLocal("vidora_current_user", channel);
  return channel;
}

export function updateChannelProfile(username, updates) {
  const clean = cleanUsername(username);
  const localUsers = getLocal("vidora_users", {});
  if (localUsers[clean]) {
    localUsers[clean] = { ...localUsers[clean], ...updates };
    setLocal("vidora_users", localUsers);
    const current = getCurrentUser();
    if (current && current.username === clean) {
      setLocal("vidora_current_user", localUsers[clean]);
    }
  }
}

// --- Subscriptions ---
export function getSubscriptions() {
  const user = getCurrentUser();
  if (!user) return [];
  const allSubs = getLocal("vidora_subs", {});
  return allSubs[user.username] || [];
}

export function isSubscribed(targetUsername) {
  return getSubscriptions().includes(cleanUsername(targetUsername));
}

export function toggleSubscribe(targetUsername) {
  const user = getCurrentUser();
  if (!user) return null;
  const target = cleanUsername(targetUsername);
  const allSubs = getLocal("vidora_subs", {});
  const list = allSubs[user.username] || [];

  if (list.includes(target)) {
    allSubs[user.username] = list.filter((u) => u !== target);
  } else {
    allSubs[user.username] = [...list, target];
  }
  setLocal("vidora_subs", allSubs);
  return allSubs[user.username].includes(target);
}

export function getSubscriberCount(channel) {
  if (!channel) return 0;
  const extra = isSubscribed(channel.username) ? 1 : 0;
  return (channel.baseSubs || 0) + extra;
}

// --- Videos (Starter + IndexedDB Uploads) ---
export async function saveUploadedVideo({ title, description, category, fileBlob, thumbnailUrl, duration }) {
  const user = getCurrentUser();
  if (!user) throw new Error("Sign in before uploading.");

  const maxBytes = 500 * 1024 * 1024;
  if (fileBlob.size > maxBytes) {
    throw new Error("Video exceeds the 500MB limit.");
  }

  const db = await openDB();
  const id = "up_" + Date.now();
  const record = {
    id,
    username: user.username,
    title: title.trim(),
    description: description.trim(),
    category,
    fileBlob,
    thumbnailUrl: thumbnailUrl || "",
    duration: duration || "0:00",
    baseViews: 1,
    baseLikes: 0,
    baseDislikes: 0,
    uploadedAt: new Date().toISOString().slice(0, 10)
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_VIDEOS, "readwrite");
    tx.objectStore(STORE_VIDEOS).put(record);
    tx.oncomplete = () => resolve(record);
    tx.onerror = () => reject(tx.error);
  });
}

export async function getAllVideos() {
  const db = await openDB();
  const uploaded = await new Promise((resolve) => {
    const tx = db.transaction(STORE_VIDEOS, "readonly");
    const req = tx.objectStore(STORE_VIDEOS).getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => resolve([]);
  });

  const formattedUploads = uploaded.map((v) => ({
    ...v,
    videoUrl: URL.createObjectURL(v.fileBlob),
    isLocalUpload: true
  }));

  const stats = getLocal("vidora_video_stats", {});
  const combined = [...formattedUploads.reverse(), ...starterVideos];

  return combined.map((v) => {
    const extra = stats[v.id] || { views: 0, likes: 0, dislikes: 0, userVote: null };
    return {
      ...v,
      views: (v.baseViews || 0) + (extra.views || 0),
      likes: (v.baseLikes || 0) + (extra.likes || 0),
      dislikes: (v.baseDislikes || 0) + (extra.dislikes || 0),
      userVote: extra.userVote || null
    };
  });
}

export async function getVideoById(id) {
  const all = await getAllVideos();
  return all.find((v) => v.id === id) || null;
}

export async function deleteUploadedVideo(id) {
  const db = await openDB();
  return new Promise((resolve) => {
    const tx = db.transaction(STORE_VIDEOS, "readwrite");
    tx.objectStore(STORE_VIDEOS).delete(id);
    tx.oncomplete = () => resolve();
  });
}

export function addVideoView(id) {
  const key = "vidora_viewed_" + id;
  if (sessionStorage.getItem(key)) return;
  sessionStorage.setItem(key, "1");

  const stats = getLocal("vidora_video_stats", {});
  const cur = stats[id] || { views: 0, likes: 0, dislikes: 0, userVote: null };
  cur.views += 1;
  stats[id] = cur;
  setLocal("vidora_video_stats", stats);
}

export function voteVideo(id, type) {
  const stats = getLocal("vidora_video_stats", {});
  const cur = stats[id] || { views: 0, likes: 0, dislikes: 0, userVote: null };

  if (cur.userVote === "like") cur.likes = Math.max(0, cur.likes - 1);
  if (cur.userVote === "dislike") cur.dislikes = Math.max(0, cur.dislikes - 1);

  if (cur.userVote === type) {
    cur.userVote = null;
  } else {
    cur.userVote = type;
    if (type === "like") cur.likes += 1;
    if (type === "dislike") cur.dislikes += 1;
  }

  stats[id] = cur;
  setLocal("vidora_video_stats", stats);
  return cur;
}

// --- Comments ---
export function getComments(videoId) {
  const all = getLocal("vidora_comments", {});
  return all[videoId] || [];
}

export function addComment(videoId, text) {
  const user = getCurrentUser();
  if (!user) throw new Error("Sign in to comment.");
  const all = getLocal("vidora_comments", {});
  const list = all[videoId] || [];
  const entry = {
    id: "c_" + Date.now(),
    username: user.username,
    displayName: user.displayName,
    text: text.trim(),
    createdAt: new Date().toLocaleDateString()
  };
  all[videoId] = [entry, ...list];
  setLocal("vidora_comments", all);
  return all[videoId];
}
